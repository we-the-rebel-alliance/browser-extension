import { afterAll, describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { buildBrand } from "../scripts/build.mjs"
import { scanDist, scanSource, selfTest } from "../scripts/brand-guard.mjs"
import { extensionIdOf, loadBrand } from "../scripts/brand-util.mjs"
import { packageRelease } from "../scripts/release.mjs"

const root = path.resolve(import.meta.dir, "..")
const tempDirs: string[] = []

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
})

describe("brand pipeline and brand-guard", () => {
  test("brand-guard self-test passes and source tree has zero brand leaks", () => {
    expect(selfTest()).toBe(true)
    expect(scanSource(root)).toEqual([])
  })

  test("brands/normal.json and brands/acme.json validate and derive distinct extension IDs", () => {
    const normal = loadBrand("brands/normal.json", root)
    const acme = loadBrand("brands/acme.json", root)
    expect(normal.id).toBe("normal")
    expect(normal.defaultPort).toBe(19991)
    expect(acme.id).toBe("acme")
    expect(acme.defaultPort).toBe(19992)
    expect(normal.unpackedExtensionId).toBeDefined()
    expect(normal.unpackedExtensionId).toBe(extensionIdOf(normal.unpackedKey)!)
    expect(acme.unpackedExtensionId).toBe(extensionIdOf(acme.unpackedKey)!)
    expect(normal.unpackedExtensionId).not.toBe(acme.unpackedExtensionId)
  })

  test("builds both normal and acme with store.zip (no key), extension.json digests, and zero cross-brand leaks", () => {
    const outRoot = mkdtempSync(path.join(os.tmpdir(), "ext-brand-build-"))
    tempDirs.push(outRoot)

    const normalBuild = buildBrand("brands/normal.json", { out: path.join(outRoot, "normal") })
    const acmeBuild = buildBrand("brands/acme.json", { out: path.join(outRoot, "acme") })

    expect(scanDist(normalBuild.distRoot, path.join(root, "brands/normal.json"), root)).toEqual([])
    expect(scanDist(acmeBuild.distRoot, path.join(root, "brands/acme.json"), root)).toEqual([])

    for (const built of [normalBuild, acmeBuild]) {
      const unpackedManifest = JSON.parse(readFileSync(path.join(built.unpackedDir, "manifest.json"), "utf8"))
      expect(unpackedManifest.name).toBe(built.brand.name)
      expect(unpackedManifest.key).toBe(built.brand.unpackedKey)

      const storeManifest = JSON.parse(execFileSync("unzip", ["-p", built.storeZip, "manifest.json"], { encoding: "utf8" }))
      expect("key" in storeManifest).toBe(false)
      expect("update_url" in storeManifest).toBe(false)
      expect(storeManifest.name).toBe(built.brand.name)

      const pin = JSON.parse(readFileSync(path.join(built.distRoot, "extension.json"), "utf8"))
      expect(pin.app).toBe(built.brand.id)
      expect(pin.extensionId).toBe(built.brand.unpackedExtensionId)
      const zipHash = createHash("sha256").update(readFileSync(built.storeZip)).digest("hex")
      expect(pin.zip.sha256).toBe(zipHash)

      for (const file of pin.files as { path: string; sha256: string; bytes: number }[]) {
        const bytes = readFileSync(path.join(built.unpackedDir, file.path))
        expect(bytes.length).toBe(file.bytes)
        expect(createHash("sha256").update(bytes).digest("hex")).toBe(file.sha256)
      }

      expect(existsSync(path.join(built.storeDir, "listing.md"))).toBe(true)
      expect(existsSync(path.join(built.storeDir, "permissions.json"))).toBe(true)
      expect(existsSync(path.join(built.storeDir, "privacy-policy.md"))).toBe(true)

      const allJs = (JSON.parse(readFileSync(path.join(built.distRoot, "extension.json"), "utf8")).files as { path: string }[])
        .filter((file) => file.path.endsWith(".js"))
        .map((file) => readFileSync(path.join(built.unpackedDir, file.path), "utf8"))
        .join("\n")
      const contentJs = readFileSync(path.join(built.unpackedDir, "content.js"), "utf8")
      expect(allJs).toContain(String(built.brand.defaultPort))
      expect(allJs).toContain(built.brand.actionTitle)
      expect(contentJs).toContain(built.brand.copy.handoffSourceLabel)
    }
  }, 30_000)

  test("packageRelease --all packages normal + acme with release.json, extension.json, and bare SHA256SUMS", () => {
    const outRoot = mkdtempSync(path.join(os.tmpdir(), "ext-release-pkg-"))
    tempDirs.push(outRoot)
    const releaseDir = path.join(outRoot, "release")
    const distDir = path.join(outRoot, "dist")
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"))
    const version = pkg.version
    const tag = `v${version}`
    const repo = "we-the-rebel-alliance/browser-extension"

    const result = packageRelease({
      all: true,
      tag,
      repository: repo,
      out: releaseDir,
      distDir,
      "dry-run": true,
    })

    const expectedAssets = [
      `acme-browser-extension-${version}.zip`,
      `acme-browser-unpacked-${version}.tar.gz`,
      "acme-extension.json",
      `browse-browser-extension-${version}.zip`,
      `browse-browser-unpacked-${version}.tar.gz`,
      "browse-extension.json",
      "extension.json",
      `normal-browser-extension-${version}.zip`,
      `normal-browser-unpacked-${version}.tar.gz`,
      "normal-extension.json",
      "normal-listing.md",
      "normal-permissions.json",
      "normal-privacy-policy.md",
      "release.json",
    ].sort()

    const actualFiles = readdirSync(releaseDir).sort()
    expect(actualFiles).toEqual([...expectedAssets, "SHA256SUMS"].sort())
    expect(result.assetNames).toEqual(expectedAssets)

    // Top-level extension.json matches normal-extension.json identically and points to the release URL.
    const topExtBytes = readFileSync(path.join(releaseDir, "extension.json"))
    const normalExtBytes = readFileSync(path.join(releaseDir, "normal-extension.json"))
    expect(topExtBytes.equals(normalExtBytes)).toBe(true)

    const topPin = JSON.parse(topExtBytes.toString("utf8"))
    expect(topPin.app).toBe("normal")
    expect(topPin.version).toBe(version)
    expect(topPin.zip.url).toBe(`https://github.com/${repo}/releases/download/${tag}/normal-browser-extension-${version}.zip`)

    const acmePin = JSON.parse(readFileSync(path.join(releaseDir, "acme-extension.json"), "utf8"))
    expect(acmePin.app).toBe("acme")
    expect(acmePin.zip.url).toBe(`https://github.com/${repo}/releases/download/${tag}/acme-browser-extension-${version}.zip`)

    // Unpacked tarball extracts to exact files pinned in extension.json.
    const unpackedExtract = path.join(outRoot, "unpacked-check")
    mkdirSync(unpackedExtract, { recursive: true })
    execFileSync("tar", ["-xzf", path.join(releaseDir, `normal-browser-unpacked-${version}.tar.gz`), "-C", unpackedExtract])
    for (const file of topPin.files as { path: string; sha256: string; bytes: number }[]) {
      const data = readFileSync(path.join(unpackedExtract, file.path))
      expect(data.length).toBe(file.bytes)
      expect(createHash("sha256").update(data).digest("hex")).toBe(file.sha256)
    }

    // release.json schema 1 validation.
    const rel = JSON.parse(readFileSync(path.join(releaseDir, "release.json"), "utf8"))
    expect(rel.schema).toBe(1)
    expect(rel.repository).toBe(repo)
    expect(rel.tag).toBe(tag)
    expect(rel.version).toBe(version)
    expect(rel.commit).toMatch(/^[0-9a-f]{40}$/)
    expect(rel.upstream.tag).toBe("v0.4.0")
    expect(Object.keys(rel.brands)).toEqual(["normal", "acme", "browse"])
    expect(rel.brands.normal.unpackedExtensionId).toBe(topPin.extensionId)
    expect(rel.brands.normal.defaultPort).toBe(19991)
    expect(rel.brands.acme.unpackedExtensionId).toBe(acmePin.extensionId)
    expect(rel.brands.acme.defaultPort).toBe(19992)
    expect(rel.brands.normal.zip.sha256).toBe(topPin.zip.sha256)
    expect(rel.brands.acme.zip.sha256).toBe(acmePin.zip.sha256)
    expect(rel.assets.map((a: { name: string }) => a.name)).toEqual(expectedAssets.filter((n) => n !== "release.json"))
    for (const asset of rel.assets as { name: string; bytes: number; sha256: string }[]) {
      const data = readFileSync(path.join(releaseDir, asset.name))
      expect(asset.bytes).toBe(data.length)
      expect(asset.sha256).toBe(createHash("sha256").update(data).digest("hex"))
    }

    // Bare-name SHA256SUMS covers every file except SHA256SUMS itself.
    const sumLines = readFileSync(path.join(releaseDir, "SHA256SUMS"), "utf8").trim().split("\n")
    expect(sumLines.length).toBe(expectedAssets.length)
    for (const line of sumLines) {
      expect(line).toMatch(/^[0-9a-f]{64}  [^/\\]+$/)
    }
    execFileSync("sha256sum", ["--check", "SHA256SUMS"], { cwd: releaseDir })
  }, 60_000)
})
