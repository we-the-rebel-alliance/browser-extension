import { describe, expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import * as protocol from "../src/agent-relay/protocol"

const root = path.resolve(import.meta.dir, "..")

describe("extension protocol v3 contract", () => {
  test("protocol version and capabilities match upstream v0.4.0 specification", () => {
    const pin = JSON.parse(fs.readFileSync(path.join(root, "upstream.pin"), "utf8")) as { protocolVersion: number }
    expect(protocol.extensionProtocolVersion).toBe(pin.protocolVersion)
    expect(protocol.extensionProtocolVersion).toBe(3)
    expect(protocol.extensionCapabilityTabRelease).toBe("tab-release")
    expect(protocol.extensionCapabilityTabWindows).toBe("tab-windows")
    expect(protocol.extensionCapabilityKeepOpen).toBe("keep-open")
    expect(protocol.extensionCapabilityTabPages).toBe("tab-pages")
    expect(protocol.extensionCapabilityNetQuiet).toBe("net-quiet")
  })

  test("relay port list includes default and fallback ports without Browser Control 19989", () => {
    expect(protocol.relayPorts).toContain(protocol.defaultRelayPort)
    expect(protocol.relayPorts).not.toContain(19989)
    for (const port of [19988, 19990, 19991, 19992, 19993, 19994, 19995, 19996, 19997]) {
      expect(protocol.relayPorts).toContain(port)
      expect(protocol.relayPortHint(port)).toBe(port)
    }
    expect(protocol.relayPortHint(19989)).toBeUndefined()
  })

  test("parseExtensionCommand accepts every v3 method and rejects invalid frames", () => {
    for (const method of [
      "ping",
      "debugger.attach",
      "debugger.detach",
      "debugger.sendCommand",
      "tabs.create",
      "tabs.remove",
      "tabs.keepOpen",
      "tabs.windows",
      "tabs.pages",
      "net.quiet",
      "tabs.group",
      "tabs.ungroup",
      "action.setAttached",
      "action.setBadge",
      "pageStatus.set",
      "pageStatus.clear",
      "runtime.reload",
      "tabs.cleanup",
      "update.notice",
      "relay.settings",
      "settings.get",
      "settings.set",
    ] as const) {
      expect(protocol.parseExtensionCommand({ id: 1, method }).method).toBe(method)
    }
    expect(() => protocol.parseExtensionCommand({ id: 1, method: "unknown.method" })).toThrow()
    expect(() => protocol.parseExtensionCommand({ id: "bad", method: "ping" })).toThrow()
  })
})
