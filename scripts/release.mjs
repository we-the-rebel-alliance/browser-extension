#!/usr/bin/env node
/**
 * Builds and packages a brand release folder with store ZIP, deterministic unpacked tarball,
 * extension.json pin, store submission kit, and verified SHA256SUMS (Decision 0034).
 *
 * Usage:
 *   node scripts/release.mjs --brand brands/<id>.json [--tag v0.1.0] [--repository owner/repo] [--out release] [--dry-run]
 */
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { parseArgs } from "node:util"
import { scanDist } from "./brand-guard.mjs"
import { ROOT } from "./brand-util.mjs"
import { buildBrand } from "./build.mjs"

function parseCli(argv) {
  const cleaned = argv[0] === "--" ? argv.slice(1) : argv
  const { values } = parseArgs({
    args: cleaned,
    options: {
      brand: { type: "string" },
      tag: { type: "string" },
      repository: { type: "string" },
      out: { type: "string", default: "release" },
      "dry-run": { type: "boolean", default: false },
    },
  })
  return values
}

function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex")
}

export function packageRelease(options) {
  if (!options.brand) throw new Error("--brand <brands/id.json> is required")
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"))
  const version = options.tag ? options.tag.replace(/^v/, "") : pkg.version
  if (options.tag && options.tag !== `v${pkg.version}`) {
    throw new Error(`Tag ${options.tag} does not match package.json version ${pkg.version}`)
  }

  const outDir = options.out.startsWith("/") ? options.out : join(ROOT, options.out)
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })

  const built = buildBrand(options.brand, { version })
  const guardFindings = scanDist(built.distRoot, join(ROOT, options.brand), ROOT)
  if (guardFindings.length > 0) {
    throw new Error(`Brand guard failed:\n${guardFindings.join("\n")}`)
  }

  const prefix = `${built.brand.id}-browser`
  const zipName = `${prefix}-extension-${version}.zip`
  const tarName = `${prefix}-unpacked-${version}.tar.gz`
  const zipPath = join(outDir, zipName)
  const tarPath = join(outDir, tarName)

  copyFileSync(built.storeZip, zipPath)

  // Deterministic tarball of unpacked/ contents
  execFileSync(
    "tar",
    ["--sort=name", "--mtime=UTC 2026-01-01", "--owner=0", "--group=0", "--numeric-owner", "-czf", tarPath, "-C", built.unpackedDir, "."],
    { stdio: "inherit" },
  )

  // Update extension.json zip.url to release asset filename or full GitHub Release download URL
  const pin = JSON.parse(readFileSync(join(built.distRoot, "extension.json"), "utf8"))
  pin.zip.url =
    options.repository && options.tag
      ? `https://github.com/${options.repository}/releases/download/${options.tag}/${zipName}`
      : zipName
  writeFileSync(join(outDir, "extension.json"), `${JSON.stringify(pin, null, 2)}\n`)

  for (const storeFile of ["listing.md", "permissions.json", "privacy-policy.md"]) {
    copyFileSync(join(built.storeDir, storeFile), join(outDir, storeFile))
  }

  const assetNames = [zipName, tarName, "extension.json", "listing.md", "permissions.json", "privacy-policy.md"].sort()
  const sums = assetNames.map((name) => `${sha256File(join(outDir, name))}  ${name}`).join("\n") + "\n"
  writeFileSync(join(outDir, "SHA256SUMS"), sums)

  // Verify SHA256SUMS in the exact way a consumer verifies it
  execFileSync("sha256sum", ["--check", "SHA256SUMS"], { cwd: outDir, stdio: "inherit" })

  console.log(`packaged ${built.brand.id} ${version} in ${outDir} (${options["dry-run"] ? "dry-run" : "release"}):`)
  for (const name of [...assetNames, "SHA256SUMS"]) {
    console.log(`  ${basename(name)}`)
  }
  return { outDir, assetNames, sums }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  packageRelease(parseCli(process.argv.slice(2)))
}
