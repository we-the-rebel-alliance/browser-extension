#!/usr/bin/env node
/**
 * Builds and packages brand release assets with store ZIP, deterministic unpacked tarball,
 * extension.json pin, store submission kit, release.json manifest, and verified SHA256SUMS (Decision 0034).
 *
 * Usage:
 *   node scripts/release.mjs --all [--primary normal] [--tag v0.1.0] [--repository owner/repo] [--commit <sha>] [--out release] [--dry-run]
 *   node scripts/release.mjs --brand brands/<id>.json [--tag v0.1.0] [--repository owner/repo] [--commit <sha>] [--out release] [--dry-run]
 */
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { parseArgs } from "node:util"
import { gzipSync } from "node:zlib"
import { scanDist } from "./brand-guard.mjs"
import { listBrandFiles, loadBrand, ROOT } from "./brand-util.mjs"
import { buildBrand } from "./build.mjs"

function parseCli(argv) {
  const cleaned = argv[0] === "--" ? argv.slice(1) : argv
  const { values } = parseArgs({
    args: cleaned,
    options: {
      all: { type: "boolean", default: false },
      brand: { type: "string" },
      primary: { type: "string" },
      tag: { type: "string" },
      repository: { type: "string" },
      commit: { type: "string" },
      out: { type: "string", default: "release" },
      "dry-run": { type: "boolean", default: false },
    },
  })
  return values
}

function sha256Buffer(data) {
  return createHash("sha256").update(data).digest("hex")
}

function sha256File(file) {
  return sha256Buffer(readFileSync(file))
}

function resolveCommit(explicit) {
  const raw =
    explicit ??
    process.env.GITHUB_SHA ??
    execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim()
  const commit = String(raw).trim()
  if (!/^[0-9a-f]{40}$/.test(commit)) {
    throw new Error(`Invalid commit SHA: ${JSON.stringify(commit)}`)
  }
  return commit
}

function resolveAssetUrl(repository, tag, name) {
  return repository && tag ? `https://github.com/${repository}/releases/download/${tag}/${name}` : name
}

function fileInfo(dir, name, url) {
  const data = readFileSync(join(dir, name))
  return {
    name,
    ...(url !== undefined ? { url } : {}),
    bytes: data.length,
    sha256: sha256Buffer(data),
  }
}

function writeDeterministicTarball(sourceDir, tarPath) {
  const tarBuffer = execFileSync(
    "tar",
    ["--sort=name", "--mtime=UTC 2026-01-01", "--owner=0", "--group=0", "--numeric-owner", "-cf", "-", "-C", sourceDir, "."],
    { maxBuffer: 64 * 1024 * 1024 },
  )
  writeFileSync(tarPath, gzipSync(tarBuffer, { level: 9 }))
}

export function packageRelease(options) {
  if (options.all && options.brand) {
    throw new Error("Pass either --all or --brand <brands/id.json>, not both")
  }
  if (!options.all && !options.brand) {
    throw new Error("Either --all or --brand <brands/id.json> is required")
  }
  if (options.repository && !/^[\w.-]+\/[\w.-]+$/.test(options.repository)) {
    throw new Error(`Invalid --repository value: ${JSON.stringify(options.repository)}`)
  }

  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"))
  const upstream = JSON.parse(readFileSync(join(ROOT, "upstream.pin"), "utf8"))
  const version = options.tag ? options.tag.replace(/^v/, "") : pkg.version
  if (options.tag && options.tag !== `v${pkg.version}`) {
    throw new Error(`Tag ${options.tag} does not match package.json version ${pkg.version}`)
  }
  const tag = options.tag ?? `v${version}`
  const commit = resolveCommit(options.commit)

  const brandFiles = options.all ? listBrandFiles(ROOT) : [options.brand]
  if (brandFiles.length === 0) {
    throw new Error("No brand JSON files found in brands/")
  }

  const outDir = options.out.startsWith("/") ? options.out : join(ROOT, options.out)
  const distBase = options.distDir ? (options.distDir.startsWith("/") ? options.distDir : join(ROOT, options.distDir)) : undefined
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })

  const loadedBrands = brandFiles.map((brandFile) => ({
    brandFile,
    brand: loadBrand(brandFile, ROOT),
  }))

  const defaultPrimaryId = loadedBrands.some((entry) => entry.brand.id === "normal")
    ? "normal"
    : loadedBrands[0].brand.id
  const primaryId = options.primary ?? defaultPrimaryId
  if (!loadedBrands.some((entry) => entry.brand.id === primaryId)) {
    throw new Error(`Primary brand "${primaryId}" was not included in the release targets`)
  }

  // Build primary brand first, then remaining brands sorted by id.
  const orderedTargets = [
    ...loadedBrands.filter((entry) => entry.brand.id === primaryId),
    ...loadedBrands.filter((entry) => entry.brand.id !== primaryId).sort((a, b) => a.brand.id.localeCompare(b.brand.id)),
  ]

  const brandsManifest = {}
  for (const { brandFile, brand } of orderedTargets) {
    const built = buildBrand(brandFile, {
      version,
      ...(distBase ? { out: join(distBase, brand.id) } : {}),
    })
    const guardFindings = scanDist(built.distRoot, join(ROOT, brandFile), ROOT)
    if (guardFindings.length > 0) {
      throw new Error(`Brand guard failed for ${brand.id}:\n${guardFindings.join("\n")}`)
    }

    const prefix = `${brand.id}-browser`
    const zipName = `${prefix}-extension-${version}.zip`
    const tarName = `${prefix}-unpacked-${version}.tar.gz`
    const brandPinName = `${brand.id}-extension.json`
    const zipPath = join(outDir, zipName)
    const tarPath = join(outDir, tarName)
    const brandPinPath = join(outDir, brandPinName)

    copyFileSync(built.storeZip, zipPath)
    writeDeterministicTarball(built.unpackedDir, tarPath)

    const pin = JSON.parse(readFileSync(join(built.distRoot, "extension.json"), "utf8"))
    pin.zip.url = resolveAssetUrl(options.repository, tag, zipName)
    writeFileSync(brandPinPath, `${JSON.stringify(pin, null, 2)}\n`)

    if (brand.id === primaryId) {
      copyFileSync(brandPinPath, join(outDir, "extension.json"))
      for (const storeFile of ["listing.md", "permissions.json", "privacy-policy.md"]) {
        copyFileSync(join(built.storeDir, storeFile), join(outDir, `${brand.id}-${storeFile}`))
      }
    }

    brandsManifest[brand.id] = {
      id: brand.id,
      name: brand.name,
      unpackedExtensionId: brand.unpackedExtensionId,
      defaultPort: brand.defaultPort,
      zip: fileInfo(outDir, zipName, resolveAssetUrl(options.repository, tag, zipName)),
      unpackedTarball: fileInfo(outDir, tarName, resolveAssetUrl(options.repository, tag, tarName)),
      pin: fileInfo(outDir, brandPinName, resolveAssetUrl(options.repository, tag, brandPinName)),
    }
  }

  const preManifestFiles = readdirSync(outDir)
    .filter((name) => name !== "release.json" && name !== "SHA256SUMS")
    .sort()
  const assets = preManifestFiles.map((name) => fileInfo(outDir, name))

  const manifest = {
    schema: 1,
    repository: options.repository ?? null,
    tag,
    version,
    commit,
    upstream: {
      repository: upstream.repository,
      tag: upstream.tag,
      commit: upstream.commit,
      treeSha256: upstream.treeSha256,
      protocolVersion: upstream.protocolVersion,
      relayVersion: upstream.relay?.version ?? null,
    },
    brands: brandsManifest,
    assets,
  }
  writeFileSync(join(outDir, "release.json"), `${JSON.stringify(manifest, null, 2)}\n`)

  const assetNames = readdirSync(outDir)
    .filter((name) => name !== "SHA256SUMS")
    .sort()
  const sums = assetNames.map((name) => `${sha256File(join(outDir, name))}  ${name}`).join("\n") + "\n"
  writeFileSync(join(outDir, "SHA256SUMS"), sums)

  // Verify SHA256SUMS in the exact way a consumer verifies it.
  execFileSync("sha256sum", ["--check", "SHA256SUMS"], { cwd: outDir, stdio: "inherit" })

  console.log(
    `packaged ${Object.keys(brandsManifest).join(", ")} ${version} in ${outDir} (${options["dry-run"] ? "dry-run" : "release"}):`,
  )
  for (const name of [...assetNames, "SHA256SUMS"]) {
    console.log(`  ${basename(name)}`)
  }
  return { outDir, assetNames, sums, manifest, brands: brandsManifest }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  packageRelease(parseCli(process.argv.slice(2)))
}
