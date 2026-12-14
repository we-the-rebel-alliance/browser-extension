#!/usr/bin/env node
/**
 * Brand guard: ensures no hardcoded product or vendor names appear in source, public assets,
 * or build scripts, and verifies cross-brand isolation on built extension outputs.
 *
 * Usage:
 *   node scripts/brand-guard.mjs
 *   node scripts/brand-guard.mjs --self-test
 *   node scripts/brand-guard.mjs --dist dist/<id> --brand brands/<id>.json
 */
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

/**
 * Forbidden vendor/product names assembled from fragments so this file carries none of them.
 * Case-insensitive rules catch every casing; case-sensitive rules catch capitalized brand words
 * without colliding with lowercase browser/CSS literals (such as window.type === "normal").
 */
const CI_FRAGMENTS = [
  ["open", "code"],
  ["anom", "aly"],
  ["anoma", ".ly"],
  ["its", "normal"],
  ["normal", " browser"],
  ["normal", "-browser"],
  ["normal", "apps"],
  ["toq", "an"],
  ["jel", "ly"],
]

const CS_FRAGMENTS = [["Nor", "mal"]]

function ciTerms() {
  return CI_FRAGMENTS.map(([a, b]) => a + b)
}

function csTerms() {
  return CS_FRAGMENTS.map(([a, b]) => a + b)
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function buildPattern(terms, flags, wordBoundary = false) {
  const escaped = terms.map((term) => (wordBoundary ? `\\b${escapeRegex(term)}\\b` : escapeRegex(term)))
  return new RegExp(`(?:${escaped.join("|")})`, flags)
}

const CI_PATTERN = buildPattern(ciTerms(), "gi")
const CS_PATTERN = buildPattern(csTerms(), "g", true)

const SOURCE_SKIP_DIRS = new Set([
  ".git",
  ".github",
  "node_modules",
  "dist",
  "release",
  ".cache",
  "brands",
  "store",
  "test",
])

const SOURCE_SKIP_FILES = new Set([
  "LICENSE",
  "NOTICE",
  "upstream.pin",
  "bun.lock",
  "package-lock.json",
])

/**
 * Vendored, byte-pinned asset directories whose licence texts name their own authors. The docs font
 * bundle is copied unchanged from the OpenMono and Inter releases (Decision 0040), so its OFL and
 * attribution files carry those upstream copyright lines and must not be edited to pass this scan.
 */
const SOURCE_SKIP_PATHS = ["docs/fonts/"]

const TEXT_FILE = /\.(?:ts|tsx|js|jsx|mjs|cjs|json|css|html|htm|svg|md|yml|yaml|sh|txt)$/i

function walkTextFiles(dir, skipDirs = new Set(), skipFiles = new Set()) {
  const results = []
  if (!statSafe(dir)?.isDirectory()) return results
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue
      results.push(...walkTextFiles(join(dir, entry.name), skipDirs, skipFiles))
    } else if (entry.isFile()) {
      if (skipFiles.has(entry.name)) continue
      if (TEXT_FILE.test(entry.name)) results.push(join(dir, entry.name))
    }
  }
  return results.sort()
}

function isSkippedPath(root, file) {
  const rel = relative(root, file).split(sep).join("/")
  return SOURCE_SKIP_PATHS.some((prefix) => rel.startsWith(prefix))
}

function statSafe(path) {
  try {
    return statSync(path)
  } catch {
    return null
  }
}

export function scanFiles(baseDir, files, extraRules = []) {
  const findings = []
  const rules = [
    { label: "forbidden brand", pattern: CI_PATTERN },
    { label: "forbidden capitalized brand", pattern: CS_PATTERN },
    ...extraRules,
  ]
  for (const file of files) {
    const rel = relative(baseDir, file).split(sep).join("/")
    for (const rule of rules) {
      rule.pattern.lastIndex = 0
      const pathMatch = rule.pattern.exec(rel)
      if (pathMatch) findings.push(`${rel}: path contains ${rule.label} ${JSON.stringify(pathMatch[0])}`)
    }
    let content
    try {
      content = readFileSync(file, "utf8")
    } catch {
      continue
    }
    if (content.includes("\u0000")) continue
    const lines = content.split(/\r?\n/)
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx]
      for (const rule of rules) {
        rule.pattern.lastIndex = 0
        const match = rule.pattern.exec(line)
        if (match) {
          findings.push(`${rel}:${idx + 1}: ${rule.label} ${JSON.stringify(match[0])}`)
        }
      }
    }
  }
  return findings
}

export function scanSource(root = ROOT) {
  const files = walkTextFiles(root, SOURCE_SKIP_DIRS, SOURCE_SKIP_FILES).filter((f) => !isSkippedPath(root, f))
  return scanFiles(root, files)
}

function loadOtherBrands(root, activeBrandId) {
  const brandsDir = join(root, "brands")
  if (!statSafe(brandsDir)?.isDirectory()) return []
  const others = []
  for (const entry of readdirSync(brandsDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json") || entry.name === "schema.json") continue
    const data = JSON.parse(readFileSync(join(brandsDir, entry.name), "utf8"))
    if (data.id && data.id !== activeBrandId) others.push(data)
  }
  return others
}

export function scanDist(distDir, brandPath, root = ROOT) {
  const brand = JSON.parse(readFileSync(brandPath, "utf8"))
  const unpackedDir = join(distDir, "unpacked")
  const storeDir = join(distDir, "store")
  const findings = []

  if (!statSafe(unpackedDir)?.isDirectory()) {
    return [`${relative(root, unpackedDir)}: missing unpacked directory`]
  }

  const extraRules = []
  const isNormal = brand.id === "normal"
  const others = loadOtherBrands(root, brand.id)
  for (const other of others) {
    const terms = [other.name, other.domain, other.cli?.npmPackage].filter(Boolean)
    if (terms.length) {
      extraRules.push({
        label: `foreign brand (${other.id})`,
        pattern: new RegExp(`(?:${terms.map(escapeRegex).join("|")})`, "gi"),
      })
    }
    if (other.shortName && other.shortName.length >= 3) {
      extraRules.push({
        label: `foreign shortName (${other.id})`,
        pattern: new RegExp(`\\b${escapeRegex(other.shortName)}\\b`, "g"),
      })
    }
  }

  const vendorOnlyRules = [
    { label: "upstream brand", pattern: buildPattern(ciTerms().slice(0, 3).concat(ciTerms().slice(7)), "gi") },
  ]
  const nonNormalRules = isNormal ? vendorOnlyRules : [{ label: "forbidden brand", pattern: CI_PATTERN }, { label: "forbidden capitalized brand", pattern: CS_PATTERN }]
  const rules = [...nonNormalRules, ...extraRules]

  const scanTarget = (dir) => {
    const files = walkTextFiles(dir)
    for (const file of files) {
      const rel = relative(distDir, file).split(sep).join("/")
      let content
      try {
        content = readFileSync(file, "utf8")
      } catch {
        continue
      }
      if (content.includes("\u0000")) continue
      const lines = content.split(/\r?\n/)
      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx]
        for (const rule of rules) {
          rule.pattern.lastIndex = 0
          const match = rule.pattern.exec(line)
          if (match) findings.push(`${rel}:${idx + 1}: ${rule.label} ${JSON.stringify(match[0])}`)
        }
      }
    }
  }

  scanTarget(unpackedDir)
  if (statSafe(storeDir)?.isDirectory()) scanTarget(storeDir)

  const manifestPath = join(unpackedDir, "manifest.json")
  if (!statSafe(manifestPath)?.isFile()) {
    findings.push("unpacked/manifest.json: missing")
  } else {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"))
    if (manifest.name !== brand.name) findings.push(`unpacked/manifest.json: name is ${JSON.stringify(manifest.name)}, expected ${JSON.stringify(brand.name)}`)
    if (manifest.description !== brand.description) findings.push(`unpacked/manifest.json: description does not match brand`)
    if (manifest.action?.default_title !== brand.actionTitle) findings.push(`unpacked/manifest.json: action.default_title does not match brand`)
  }

  return findings
}

export function selfTest() {
  const temp = mkdtempSync(join(tmpdir(), "brand-guard-test-"))
  try {
    const [t0, t1, t2] = ciTerms()
    const [cs0] = csTerms()
    const cleanDir = join(temp, "clean")
    mkdirSync(join(cleanDir, "src"), { recursive: true })
    writeFileSync(join(cleanDir, "src/index.ts"), 'export const title = "Browser Extension";\nconst mode = "normal";\n')
    const cleanFindings = scanSource(cleanDir)
    if (cleanFindings.length !== 0) throw new Error(`clean tree failed: ${cleanFindings.join("; ")}`)

    const dirtyDir = join(temp, "dirty")
    mkdirSync(join(dirtyDir, "src"), { recursive: true })
    writeFileSync(join(dirtyDir, "src/a.ts"), `export const x = "${t0}";\n`)
    writeFileSync(join(dirtyDir, "src/b.ts"), `export const y = "${t1}";\n`)
    writeFileSync(join(dirtyDir, "src/c.ts"), `export const z = "${t2}";\n`)
    writeFileSync(join(dirtyDir, "src/d.ts"), `export const n = "${cs0}";\n`)
    const dirtyFindings = scanSource(dirtyDir)
    if (dirtyFindings.length < 4) throw new Error(`expected >= 4 findings, got ${dirtyFindings.length}`)

    const excludedDir = join(temp, "excluded")
    mkdirSync(join(excludedDir, "brands"), { recursive: true })
    writeFileSync(join(excludedDir, "LICENSE"), `${t0}\n`)
    writeFileSync(join(excludedDir, "NOTICE"), `${t1}\n`)
    writeFileSync(join(excludedDir, "upstream.pin"), `${t0}\n`)
    writeFileSync(join(excludedDir, "brands/sample.json"), `${cs0}\n`)
    if (scanSource(excludedDir).length !== 0) throw new Error("excluded files should be skipped")

    // The vendored, byte-pinned docs font licence texts are skipped; docs prose beside them is not.
    const pinnedDir = join(temp, "pinned")
    mkdirSync(join(pinnedDir, "docs/fonts/openmono"), { recursive: true })
    writeFileSync(join(pinnedDir, "docs/fonts/openmono/OFL.txt"), `Copyright (c) 2026, ${cs0}.\n`)
    if (scanSource(pinnedDir).length !== 0) throw new Error("vendored font licence should be skipped")
    writeFileSync(join(pinnedDir, "docs/index.md"), `${t0}\n`)
    if (scanSource(pinnedDir).length === 0) throw new Error("docs prose must still be scanned")

    return true
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

function parseCli(argv) {
  let distDir
  let brandPath
  let runSelfTest = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--self-test") runSelfTest = true
    else if (arg === "--dist") distDir = argv[++i]
    else if (arg === "--brand") brandPath = argv[++i]
    else throw new Error(`Unknown argument: ${arg}`)
  }
  return { distDir, brandPath, runSelfTest }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { distDir, brandPath, runSelfTest } = parseCli(process.argv.slice(2))
  if (runSelfTest) {
    selfTest()
    console.log("brand-guard self-test: ok")
    process.exit(0)
  }
  if (distDir || brandPath) {
    if (!distDir || !brandPath) {
      console.error("Both --dist and --brand are required together")
      process.exit(2)
    }
    const findings = scanDist(join(ROOT, distDir), join(ROOT, brandPath), ROOT)
    for (const finding of findings) console.error(finding)
    if (findings.length > 0) {
      console.error(`brand-guard (${distDir}): ${findings.length} finding(s)`)
      process.exit(1)
    }
    console.log(`brand-guard (${distDir}): ok`)
    process.exit(0)
  }
  const findings = scanSource(ROOT)
  for (const finding of findings) console.error(finding)
  if (findings.length > 0) {
    console.error(`brand-guard: ${findings.length} finding(s)`)
    process.exit(1)
  }
  console.log("brand-guard: ok")
}
