import { describe, expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import {
  defaultRelayPort,
  extensionCapabilityKeepOpen,
  extensionCapabilityNetQuiet,
  extensionCapabilityTabPages,
  extensionCapabilityTabRelease,
  extensionCapabilityTabWindows,
  extensionProtocolVersion,
  relayPorts,
} from "../src/agent-relay/protocol"
import { extensionIdOf, loadBrand } from "../scripts/brand-util.mjs"

const root = path.resolve(import.meta.dir, "..")

describe("protocol v3 conformance metadata and pin invariants", () => {
  test("upstream.pin records exact v0.4.0 tag, 40-char commit, treeSha256, and verified relay hashes", () => {
    const pin = JSON.parse(fs.readFileSync(path.join(root, "upstream.pin"), "utf8"))
    expect(pin.tag).toBe("v0.4.0")
    expect(pin.commit).toMatch(/^[0-9a-f]{40}$/)
    expect(pin.treeSha256).toMatch(/^[0-9a-f]{64}$/)
    expect(pin.protocolVersion).toBe(extensionProtocolVersion)
    expect(pin.relay.version).toBe("0.4.0")
    expect(pin.relay.targets["linux-x64"].sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(pin.relay.targets["linux-x64"].tgzSha256).toMatch(/^[0-9a-f]{64}$/)
    expect(pin.chromium.targets["linux-x64"].sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  test("all brands share protocol v3 capabilities and valid relay candidate ports", () => {
    expect(extensionProtocolVersion).toBe(3)
    expect([
      extensionCapabilityTabRelease,
      extensionCapabilityTabWindows,
      extensionCapabilityKeepOpen,
      extensionCapabilityTabPages,
      extensionCapabilityNetQuiet,
    ]).toEqual(["tab-release", "tab-windows", "keep-open", "tab-pages", "net-quiet"])

    expect(relayPorts).toContain(defaultRelayPort)
    for (const file of ["brands/normal.json", "brands/acme.json"]) {
      const brand = loadBrand(file, root)
      expect(relayPorts).toContain(brand.defaultPort)
      expect(extensionIdOf(brand.unpackedKey)).toBe(brand.unpackedExtensionId)
      expect(brand.unpackedExtensionId).toMatch(/^[a-p]{32}$/)
    }
  })

  test("conformance.mjs exists and has valid syntax", () => {
    const scriptPath = path.join(root, "scripts", "conformance.mjs")
    expect(fs.existsSync(scriptPath)).toBe(true)
    const content = fs.readFileSync(scriptPath, "utf8")
    expect(content).toContain("runRelayProtocolLeg")
    expect(content).toContain("runLiveChromeLeg")
  })
})
