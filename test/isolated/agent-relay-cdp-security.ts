import { beforeEach, describe, expect, test } from "bun:test"
import { installChrome, settle, type StubEvent } from "../chrome-stub"
import { installFakeRelaySocket } from "../relay-stub"

// End-to-end adversarial verification over the real relay WebSocket link:
// 1. Denied CDP commands (cookie/storage/Fetch/Browser/non-allowlisted Target, plus case & whitespace bypasses) fail
//    closed with CDP_METHOD_DENIED and never reach chrome.debugger.sendCommand.
// 2. Legitimate CDP commands succeed on granted tabs.
// 3. Cross-origin child targets are auto-detached & dropped, and commands to disallowed/unknown sessionIds fail with
//    CDP_CROSS_ORIGIN_TARGET_DENIED.
// 4. Cookie and credential headers in Network.* events are redacted before forwarding over the WebSocket.
// 5. Ungranted tabs fail closed with TAB_NOT_GRANTED across debugger.attach, debugger.sendCommand, and tab-scoped RPCs,
//    while explicit grants set the visible ON badge immediately and revoke cleanly on detach / take-back / cancel.
// Run by ../isolated.test.ts in its own process.

const stub = installChrome()
;(globalThis as { __BROWSER_EXT_BUILD__?: string }).__BROWSER_EXT_BUILD__ = "test"
const TOKEN = "test-token-0123456789abcdefghijklmnopqrstuv"
const PORT = 19913
const socket = installFakeRelaySocket({ port: PORT, token: TOKEN })

const debuggerCalls: Array<{ type: "attach" | "detach" | "sendCommand"; tabId?: number; sessionId?: string; method?: string; params?: unknown }> = []
const dbg = stub.chrome.debugger as unknown as {
  attach: (d: { tabId: number }, v: string) => Promise<void>
  detach: (d: { tabId: number }) => Promise<void>
  sendCommand: (d: { tabId: number; sessionId?: string }, m: string, p?: unknown) => Promise<unknown>
  onEvent: StubEvent
  onDetach: StubEvent
}
dbg.attach = async ({ tabId }) => {
  debuggerCalls.push({ type: "attach", tabId })
}
dbg.detach = async ({ tabId }) => {
  debuggerCalls.push({ type: "detach", tabId })
}
dbg.sendCommand = async ({ tabId, sessionId }, method, params) => {
  debuggerCalls.push({ type: "sendCommand", tabId, sessionId, method, params })
  return { ok: true, method }
}

await stub.chrome.storage.local.set({ agentRelayPort: PORT, agentRelayTokens: { [`127.0.0.1:${PORT}`]: TOKEN } })
const { createAgentRelay } = await import("../../src/background/agent-relay")
const { TabGrants } = await import("../../src/background/tab-grants")
const relay = createAgentRelay({ changed: () => {}, badgesChanged: () => {} })

async function until(check: () => boolean) {
  for (let i = 0; i < 300 && !check(); i++) await settle()
  expect(check()).toBe(true)
}

let nextId = 1
async function rpc(method: string, params: Record<string, unknown> = {}) {
  const id = nextId++
  socket().deliver({ id, method, params })
  await until(() => socket().received.some((m) => m.id === id))
  return socket().received.find((m) => m.id === id)!
}

await until(() => relay.state().status === "connected")

beforeEach(async () => {
  stub.state.windows.clear()
  stub.state.tabs.clear()
  stub.state.groups.clear()
  debuggerCalls.length = 0
  socket().received.length = 0
  await TabGrants.clearAll()
})

describe("relay WebSocket adversarial security", () => {
  test("ungranted user tab cannot be attached, driven, probed, grouped, or shown a handoff card", async () => {
    const win = await stub.chrome.windows.create({ url: "https://bank.example/account", focused: true })
    const userTabId = win.tabs[0]!.id

    expect((await rpc("debugger.attach", { tabId: userTabId })).error).toContain("TAB_NOT_GRANTED")
    expect((await rpc("debugger.sendCommand", { tabId: userTabId, method: "Page.captureScreenshot" })).error).toContain("TAB_NOT_GRANTED")
    expect((await rpc("tabs.group", { tabId: userTabId, sessionId: "hijack" })).error).toContain("TAB_NOT_GRANTED")
    expect((await rpc("tabs.ungroup", { tabId: userTabId })).error).toContain("TAB_NOT_GRANTED")
    expect((await rpc("tabs.remove", { tabId: userTabId })).error).toContain("TAB_NOT_GRANTED")
    expect(
      (await rpc("pageStatus.set", { tabId: userTabId, status: { state: "waiting", owner: "session", handoffId: "h1", message: "Fake" } })).error,
    ).toContain("TAB_NOT_GRANTED")

    // Probing window/page metadata for ungranted tabs reveals nothing
    expect((await rpc("tabs.windows", { tabIds: [userTabId] })).result).toEqual({ windows: {} })
    expect((await rpc("tabs.pages", { tabIds: [userTabId] })).result).toEqual({ pages: {} })

    // Zero calls reached chrome.debugger
    expect(debuggerCalls).toEqual([])
    expect(stub.state.tabs.has(userTabId)).toBe(true)
  })

  test("explicit grant sets visible ON badge immediately, enforces CDP deny-list, and revokes on detach/take-back", async () => {
    const win = await stub.chrome.windows.create({ url: "https://app.example/home", focused: true })
    const userTabId = win.tabs[0]!.id

    // User clicks toolbar button to lend tab
    await relay.attachTab(userTabId)
    expect((await rpc("debugger.attach", { tabId: userTabId })).error).toBeUndefined()
    // Visible per-tab ON badge set immediately before action.setAttached
    expect(relay.badge(userTabId)?.text).toBe("ON")

    // Denied methods (including case & whitespace evasions) NEVER reach chrome.debugger.sendCommand
    debuggerCalls.length = 0
    for (const [method, params] of [
      ["Network.getAllCookies", {}],
      ["Network.getCookies", {}],
      ["Storage.getCookies", {}],
      ["Page.getCookies", {}],
      ["Network.setCookie", { name: "x", value: "y" }],
      ["Storage.setCookies", { cookies: [] }],
      ["Fetch.enable", {}],
      ["Browser.close", {}],
      ["Browser.getVersion", {}],
      ["Browser.grantPermissions", { permissions: ["cookies"] }],
      ["Target.getTargets", {}],
      ["Target.createTarget", { url: "https://evil.example" }],
      ["Target.attachToTarget", { targetId: "foreign" }],
      ["Target.exposeDevToolsProtocol", { targetId: "foreign" }],
      ["Target.setDiscoverTargets", { discover: true }],
      ["Target.getTargetInfo", { targetId: "foreign" }],
      ["network.getAllCookies", {}],
      ["STORAGE.GETCOOKIES", {}],
      [" Network.getAllCookies ", {}],
    ] as const) {
      const res = await rpc("debugger.sendCommand", { tabId: userTabId, method, params })
      expect(String(res.error)).toContain("CDP_METHOD_DENIED")
    }
    expect(debuggerCalls).toEqual([])

    // Legitimate CDP commands succeed
    for (const [method, params] of [
      ["Page.navigate", { url: "https://app.example/next" }],
      ["Page.captureScreenshot", {}],
      ["Accessibility.getFullAXTree", {}],
      ["DOM.getDocument", {}],
      ["Input.dispatchMouseEvent", { type: "mousePressed", x: 1, y: 2 }],
      ["Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }],
      ["Target.detachFromTarget", { sessionId: "s-none" }],
      ["Target.getTargetInfo", {}],
      ["Network.enable", {}],
      ["Runtime.evaluate", { expression: "1+1" }],
    ] as const) {
      const res = await rpc("debugger.sendCommand", { tabId: userTabId, method, params })
      expect(res.error).toBeUndefined()
    }
    expect(debuggerCalls.filter((c) => c.type === "sendCommand")).toHaveLength(10)

    // User clicks toolbar again to take back -> immediate revocation even before debugger.detach
    await relay.attachTab(userTabId)
    expect((await rpc("debugger.sendCommand", { tabId: userTabId, method: "Runtime.evaluate", params: { expression: "1" } })).error).toContain(
      "TAB_NOT_GRANTED",
    )
    expect((await rpc("debugger.detach", { tabId: userTabId })).error).toBeUndefined()
    expect(relay.badge(userTabId)).toBeUndefined()
    expect((await rpc("debugger.attach", { tabId: userTabId })).error).toContain("TAB_NOT_GRANTED")
  })

  test("cross-origin child target is auto-detached & dropped, while same-origin child target & redacted Network events work", async () => {
    await stub.chrome.windows.create({ url: "https://user.example/", focused: true })
    const created = await rpc("tabs.create", { url: "https://app.example/main", active: false })
    expect(created.error).toBeUndefined()
    const tabId = (created.result as { tabId: number }).tabId
    expect((await rpc("debugger.attach", { tabId })).error).toBeUndefined()
    expect(relay.badge(tabId)?.text).toBe("ON")

    // Cross-origin child iframe attaches in Chrome
    debuggerCalls.length = 0
    dbg.onEvent.emit(
      { tabId },
      "Target.attachedToTarget",
      { sessionId: "child-xorig", targetInfo: { targetId: "t-xo", type: "iframe", url: "https://evil.example/ad" } },
    )
    await until(() => debuggerCalls.some((c) => c.type === "sendCommand" && c.method === "Target.detachFromTarget"))
    // Relay never sees Target.attachedToTarget for cross-origin target
    expect(
      socket().received.some(
        (m) => m.method === "debugger.event" && m.params?.method === "Target.attachedToTarget" && (m.params?.params as Record<string, unknown>)?.sessionId === "child-xorig",
      ),
    ).toBe(false)
    // Commands targeting that sessionId fail closed
    expect((await rpc("debugger.sendCommand", { tabId, sessionId: "child-xorig", method: "Runtime.evaluate", params: { expression: "document.cookie" } })).error).toContain(
      "CDP_CROSS_ORIGIN_TARGET_DENIED",
    )

    // Same-origin iframe attaches and is forwarded
    dbg.onEvent.emit(
      { tabId },
      "Target.attachedToTarget",
      { sessionId: "child-same", targetInfo: { targetId: "t-same", type: "iframe", url: "https://app.example/widget" } },
    )
    await until(() =>
      socket().received.some(
        (m) => m.method === "debugger.event" && m.params?.method === "Target.attachedToTarget" && (m.params?.params as Record<string, unknown>)?.sessionId === "child-same",
      ),
    )
    expect((await rpc("debugger.sendCommand", { tabId, sessionId: "child-same", method: "DOM.getDocument", params: {} })).error).toBeUndefined()

    // Network extra-info events redact Cookie / Set-Cookie / Authorization / cookie lists
    dbg.onEvent.emit({ tabId }, "Network.requestWillBeSentExtraInfo", {
      requestId: "req-1",
      associatedCookies: [{ cookie: { name: "sid", value: "httponly-secret", httpOnly: true }, blockedReasons: [] }],
      headers: { Cookie: "sid=httponly-secret", Authorization: "Bearer secret", "X-Ok": "1" },
    })
    dbg.onEvent.emit({ tabId }, "Network.responseReceivedExtraInfo", {
      requestId: "req-1",
      blockedCookies: [{ cookieLine: "sid=1", blockedReasons: [] }],
      exemptedCookies: [{ cookie: { name: "sid", value: "1" }, exemptedReason: "SameSite" }],
      headers: { "Set-Cookie": "sid=new-secret; HttpOnly", "Content-Type": "text/html" },
      headersText: "HTTP/1.1 200 OK\r\nSet-Cookie: sid=new-secret; HttpOnly\r\n\r\n",
    })

    await until(() => socket().received.some((m) => m.method === "debugger.event" && m.params?.method === "Network.responseReceivedExtraInfo"))
    const reqEv = socket().received.find((m) => m.method === "debugger.event" && m.params?.method === "Network.requestWillBeSentExtraInfo")!
    const resEv = socket().received.find((m) => m.method === "debugger.event" && m.params?.method === "Network.responseReceivedExtraInfo")!

    const reqParams = reqEv.params!.params as Record<string, unknown>
    expect(reqParams.associatedCookies).toEqual([])
    expect(reqParams.headers).toEqual({ Cookie: "[REDACTED]", Authorization: "[REDACTED]", "X-Ok": "1" })

    const resParams = resEv.params!.params as Record<string, unknown>
    expect(resParams.blockedCookies).toEqual([])
    expect(resParams.exemptedCookies).toEqual([])
    expect(resParams.headers).toEqual({ "Set-Cookie": "[REDACTED]", "Content-Type": "text/html" })
    expect(resParams.headersText).toBe("HTTP/1.1 200 OK\r\nSet-Cookie: [REDACTED]\r\n\r\n")

    // Debugging-bar cancel revokes grant, clears badge, blocks subsequent attach/sendCommand
    dbg.onDetach.emit({ tabId }, "canceled_by_user")
    await until(() => socket().received.some((m) => m.method === "debugger.detached" && m.params?.reason === "canceled_by_user"))
    expect(relay.badge(tabId)).toBeUndefined()
    expect((await rpc("debugger.sendCommand", { tabId, method: "Runtime.evaluate", params: { expression: "1" } })).error).toContain("TAB_NOT_GRANTED")
    expect((await rpc("debugger.attach", { tabId })).error).toContain("TAB_NOT_GRANTED")
  })

  test("tabs.create refuses restricted browser and extension URLs", async () => {
    await stub.chrome.windows.create({ url: "https://user.example/", focused: true })
    const beforeCount = stub.state.tabs.size
    expect((await rpc("tabs.create", { url: "chrome://settings" })).error).toContain("TAB_RESTRICTED")
    expect((await rpc("tabs.create", { url: "chrome-extension://stubextensionid/onboarding.html" })).error).toContain("TAB_RESTRICTED")
    expect(stub.state.tabs.size).toBe(beforeCount)
  })
})
