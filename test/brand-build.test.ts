import { afterAll, describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { buildBrand } from "../scripts/build.mjs"
import { scanDist, scanSource, selfTest } from "../scripts/brand-guard.mjs"
import { extensionIdOf, loadBrand } from "../scripts/brand-util.mjs"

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
})
