#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { chmodSync, copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { listBrandFiles, loadBrand, renderPrivacyPolicy, renderStoreListing, ROOT, walkFiles } from "./brand-util.mjs"

function parseCli(argv) {
  const cleaned = argv[0] === "--" ? argv.slice(1) : argv
  const { values } = parseArgs({
    args: cleaned,
    options: {
      brand: { type: "string" },
      version: { type: "string" },
      out: { type: "string" },
    },
  })
  return values
}

function manifestVersionFields(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-dev\.(\d+))?/.exec(version)
  if (!match) throw new Error(`Invalid extension version: ${version}`)
  const base = `${match[1]}.${match[2]}.${match[3]}`
  return match[4] ? { version: `${base}.${match[4]}`, version_name: version } : { version: base }
}

const DETERMINISTIC_EPOCH = new Date("2026-01-01T00:00:00.000Z")

function resolveZipDate() {
  const raw = process.env.SOURCE_DATE_EPOCH?.trim()
  if (!raw) return DETERMINISTIC_EPOCH
  const seconds = Number(raw)
  if (!Number.isFinite(seconds)) throw new Error(`Invalid SOURCE_DATE_EPOCH: ${raw}`)
  return new Date(seconds * 1000)
}

function normalizeStaging(dir, date = DETERMINISTIC_EPOCH) {
  const files = []
  const dirs = new Set([dir])
  for (const file of walkFiles(dir)) {
    const full = join(dir, file.path)
    chmodSync(full, 0o644)
    utimesSync(full, date, date)
    files.push(file.path)
    let parent = full.slice(0, full.lastIndexOf("/"))
    while (parent.length > dir.length) {
      dirs.add(parent)
      parent = parent.slice(0, parent.lastIndexOf("/"))
    }
  }
  for (const d of dirs) {
    chmodSync(d, 0o755)
    utimesSync(d, date, date)
  }
  return files
}

function checkStorePermissions(manifest, root) {
  const allow = JSON.parse(readFileSync(join(root, "store", "permissions.json"), "utf8"))
  const sorted = (arr) => [...(arr ?? [])].sort()
  if (JSON.stringify(sorted(manifest.permissions)) !== JSON.stringify(sorted(allow.permissions))) {
    throw new Error("manifest permissions differ from store/permissions.json")
  }
  if (JSON.stringify(sorted(manifest.host_permissions)) !== JSON.stringify(sorted(allow.host_permissions))) {
    throw new Error("manifest host_permissions differ from store/permissions.json")
  }
}

export function buildBrand(brandFile, options = {}) {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"))
  const upstream = JSON.parse(readFileSync(join(ROOT, "upstream.pin"), "utf8"))
  const version = options.version ?? pkg.version
  const brand = loadBrand(brandFile, ROOT)
  const distRoot = options.out ? (options.out.startsWith("/") ? options.out : join(ROOT, options.out)) : join(ROOT, "dist", brand.id)
  const unpackedDir = join(distRoot, "unpacked")
  const storeDir = join(distRoot, "store")
  const stagingDir = join(distRoot, ".staging-zip")
  const storeZip = join(distRoot, "store.zip")
  const buildStamp = process.env.BROWSER_EXT_BUILD ?? `${version}+${brand.id}`

  rmSync(distRoot, { recursive: true, force: true })
  mkdirSync(unpackedDir, { recursive: true })
  mkdirSync(storeDir, { recursive: true })

  const viteEnv = {
    ...process.env,
    BROWSER_BRAND_FILE: brandFile,
    BROWSER_OUT_DIR: unpackedDir,
    BROWSER_EXT_BUILD: buildStamp,
  }
  execFileSync("bun", ["x", "vite", "build"], { cwd: ROOT, env: viteEnv, stdio: "inherit" })
  execFileSync("bun", ["x", "vite", "build", "-c", "vite.content.config.ts"], { cwd: ROOT, env: viteEnv, stdio: "inherit" })

  // Replace public fallback icons strictly with the active brand's icons.
  const iconsDest = join(unpackedDir, "icons")
  rmSync(iconsDest, { recursive: true, force: true })
  mkdirSync(iconsDest, { recursive: true })
  const iconSrcDir = join(ROOT, brand.icons.dir)
  for (const key of ["svg", "16", "32", "48", "128"]) {
    const srcName = brand.icons[key]
    const destName = key === "svg" ? "logo.svg" : `icon-${key}.png`
    copyFileSync(join(iconSrcDir, srcName), join(iconsDest, destName))
  }

  // Generate manifest.json from template + brand profile.
  const template = JSON.parse(readFileSync(join(ROOT, "public", "manifest.json"), "utf8"))
  const verFields = manifestVersionFields(version)
  const unpackedManifest = {
    ...template,
    name: brand.name,
    short_name: brand.shortName,
    description: brand.description,
    ...verFields,
    key: brand.unpackedKey,
    action: {
      ...template.action,
      default_title: brand.actionTitle,
    },
  }
  checkStorePermissions(unpackedManifest, ROOT)
  writeFileSync(join(unpackedDir, "manifest.json"), `${JSON.stringify(unpackedManifest, null, 2)}\n`)

  // Generate store/ submission kit strictly from the brand profile.
  const permissionsSnapshot = JSON.parse(readFileSync(join(ROOT, "store", "permissions.json"), "utf8"))
  permissionsSnapshot.brand = brand.id
  permissionsSnapshot.extensionName = brand.name
  writeFileSync(join(storeDir, "permissions.json"), `${JSON.stringify(permissionsSnapshot, null, 2)}\n`)
  writeFileSync(join(storeDir, "listing.md"), renderStoreListing(brand, version))
  writeFileSync(join(storeDir, "privacy-policy.md"), renderPrivacyPolicy(brand))

  // Build CWS / Edge Add-ons store.zip (omitting `key`, `update_url`, `.map`, `relay-pairing.json`).
  rmSync(stagingDir, { recursive: true, force: true })
  cpSync(unpackedDir, stagingDir, { recursive: true })
  rmSync(join(stagingDir, "relay-pairing.json"), { force: true })
  const storeManifest = { ...unpackedManifest }
  delete storeManifest.key
  delete storeManifest.update_url
  writeFileSync(join(stagingDir, "manifest.json"), `${JSON.stringify(storeManifest, null, 2)}\n`)
  const zipEntries = normalizeStaging(stagingDir, resolveZipDate()).filter(
    (rel) => !rel.endsWith(".map") && rel !== ".DS_Store" && !rel.endsWith("/.DS_Store") && rel !== "relay-pairing.json",
  )
  rmSync(storeZip, { force: true })
  const zipEnv = { ...process.env, TZ: "UTC" }
  delete zipEnv.ZIP
  delete zipEnv.ZIPOPT
  execFileSync("zip", ["-qX", storeZip, ...zipEntries], { cwd: stagingDir, env: zipEnv })
  rmSync(stagingDir, { recursive: true, force: true })

  // Generate extension.json matching browse-plugin ExtensionPin shape.
  const files = walkFiles(unpackedDir)
  const totalBytes = files.reduce((sum, entry) => sum + entry.bytes, 0)
  const zipBytes = readFileSync(storeZip)
  const pin = {
    app: brand.id,
    artifact: "extension",
    version,
    channel: version.includes("-dev.") ? "dev" : "stable",
    upstream: upstream.repository,
    upstreamTag: upstream.tag,
    upstreamCommit: upstream.commit,
    licence: upstream.license,
    license: upstream.license,
    copyright: `${upstream.copyright}; Copyright (c) 2026 we-the-rebel-alliance`,
    extensionId: brand.unpackedExtensionId,
    zip: {
      url: "store.zip",
      sha256: createHash("sha256").update(zipBytes).digest("hex"),
      bytes: zipBytes.length,
    },
    totalBytes,
    files,
    pinnedAt: process.env.SOURCE_DATE_EPOCH ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000).toISOString() : new Date().toISOString(),
  }
  writeFileSync(join(distRoot, "extension.json"), `${JSON.stringify(pin, null, 2)}\n`)
  console.log(`built ${brand.id} (${version}): ${files.length} files, ${totalBytes} bytes, store.zip ${zipBytes.length} bytes, id ${brand.unpackedExtensionId}`)
  return { brand, distRoot, unpackedDir, storeZip, storeDir, pin }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const args = parseCli(process.argv.slice(2))
  const targets = args.brand ? [args.brand] : listBrandFiles(ROOT)
  if (targets.length === 0) throw new Error("No brand JSON files found in brands/")
  for (const target of targets) {
    buildBrand(target, { version: args.version, out: args.out })
  }
}
