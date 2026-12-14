import { describe, expect, test } from "bun:test"
import { installChrome } from "./chrome-stub"

const stub = installChrome()
const { assertCdpCommandAllowed, createCdpPolicy, isAllowedChildTargetUrl, sanitizeCdpEvent } = await import(
  "../src/background/agent-relay/cdp-policy"
)
const { createAgentRelayLog } = await import("../src/background/agent-relay/log")

describe("assertCdpCommandAllowed (fail-closed CDP deny-list)", () => {
  test("blocks cookie, storage, cache, and Fetch.* methods with CDP_METHOD_DENIED", () => {
    const denied = [
      "Network.getAllCookies",
      "Network.getCookies",
      "Storage.getCookies",
      "Page.getCookies",
      "Network.setCookie",
      "Network.setCookies",
      "Network.deleteCookies",
      "Network.clearBrowserCookies",
      "Network.clearBrowserCache",
      "Storage.setCookies",
      "Storage.clearCookies",
      "Storage.clearDataForOrigin",
      "Storage.clearDataForStorageKey",
      "Fetch.enable",
      "Fetch.disable",
      "Fetch.continueRequest",
      "Fetch.fulfillRequest",
      "Fetch.getResponseBody",
      "Fetch.takeResponseBodyAsStream",
      "Fetch.failRequest",
    ]
    for (const method of denied) {
      expect(() => assertCdpCommandAllowed(method, {})).toThrow("CDP_METHOD_DENIED")
    }
  })

  test("blocks every Browser.* method unconditionally", () => {
    for (const method of [
      "Browser.getVersion",
      "Browser.close",
      "Browser.grantPermissions",
      "Browser.setPermission",
      "Browser.resetPermissions",
      "Browser.setDownloadBehavior",
      "Browser.getWindowForTarget",
      "Browser.getWindowBounds",
      "Browser.setWindowBounds",
      "Browser.getHistogram",
      "Browser.anythingFuture",
    ]) {
      expect(() => assertCdpCommandAllowed(method, {})).toThrow("CDP_METHOD_DENIED")
    }
  })

  test("enforces strict Target.* allowlist", () => {
    const deniedTargets = [
      ["Target.getTargets", {}],
      ["Target.createTarget", { url: "https://example.com" }],
      ["Target.closeTarget", { targetId: "t1" }],
      ["Target.activateTarget", { targetId: "t1" }],
      ["Target.attachToTarget", { targetId: "t1" }],
      ["Target.attachToBrowserTarget", {}],
      ["Target.createBrowserContext", {}],
      ["Target.disposeBrowserContext", { browserContextId: "bc1" }],
      ["Target.getBrowserContexts", {}],
      ["Target.exposeDevToolsProtocol", { targetId: "t1" }],
      ["Target.setDiscoverTargets", { discover: true }],
      ["Target.sendMessageToTarget", { targetId: "t1", message: "{}" }],
      ["Target.autoAttachRelated", { targetId: "t1", waitForDebuggerOnStart: false }],
      ["Target.setRemoteLocations", { locations: [] }],
      ["Target.unknownNewMethod", {}],
      ["Target.getTargetInfo", { targetId: "foreign" }],
      ["Target.getTargetInfo", { targetId: "" }],
      ["Target.getTargetInfo", { targetId: null }],
      ["Target.setAutoAttach", { autoAttach: true, filter: [{ type: "browser" }] }],
      ["Target.setAutoAttach", { autoAttach: true, filter: [{ type: "browser", exclude: false }] }],
      ["Target.setAutoAttach", { autoAttach: true, filter: [{ type: "page" }] }],
      ["Target.setAutoAttach", { autoAttach: true, filter: [{ type: "page", exclude: false }] }],
      ["Target.setAutoAttach", { autoAttach: true, filter: [{ type: "tab" }] }],
      ["Target.setAutoAttach", { autoAttach: true, filter: [{ type: "background_page" }] }],
      ["Target.setAutoAttach", { autoAttach: true, filter: "invalid" }],
      ["Target.setAutoAttach", { autoAttach: true, filter: ["bad"] }],
    ] as const
    for (const [method, params] of deniedTargets) {
      expect(() => assertCdpCommandAllowed(method, params)).toThrow("CDP_METHOD_DENIED")
    }

    // Allowed Target.* calls
    expect(() => assertCdpCommandAllowed("Target.getTargetInfo", undefined)).not.toThrow()
    expect(() => assertCdpCommandAllowed("Target.getTargetInfo", {})).not.toThrow()
    expect(() => assertCdpCommandAllowed("Target.getTargetInfo", { targetId: undefined })).not.toThrow()
    expect(() => assertCdpCommandAllowed("Target.detachFromTarget", { sessionId: "s1" })).not.toThrow()
    expect(() =>
      assertCdpCommandAllowed("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }),
    ).not.toThrow()
    expect(() =>
      assertCdpCommandAllowed("Target.setAutoAttach", {
        autoAttach: true,
        waitForDebuggerOnStart: true,
        flatten: true,
        filter: [
          { type: "browser", exclude: true },
          { type: "page", exclude: true },
          { type: "tab", exclude: true },
          { type: "iframe", exclude: false },
          { type: "worker", exclude: false },
          {},
        ],
      }),
    ).not.toThrow()
  })

  test("rejects casing bypasses, whitespace padding, and malformed method names fail-closed", () => {
    const evasions: unknown[] = [
      "network.getAllCookies",
      "NETWORK.GETALLCOOKIES",
      "nEtWoRk.gEtCoOkIeS",
      "STORAGE.GETCOOKIES",
      "page.getcookies",
      "browser.getVersion",
      "BROWSER.CLOSE",
      "fetch.enable",
      "target.getTargets",
      "TARGET.ATTACHTOBROWSERTARGET",
      " Network.getAllCookies",
      "Network.getAllCookies ",
      " Network.getAllCookies ",
      "Network .getAllCookies",
      "Network.\tgetAllCookies",
      "Network.\ngetAllCookies",
      " Page.navigate ",
      "",
      "   ",
      "Network",
      "Network.",
      ".getAllCookies",
      "Network.getAll.Cookies",
      "Network.get_all_cookies",
      123,
      null,
      undefined,
      {},
      [],
    ]
    for (const method of evasions) {
      expect(() => assertCdpCommandAllowed(method, {})).toThrow("CDP_METHOD_DENIED")
    }
    expect(() => assertCdpCommandAllowed("Page.navigate", ["not-an-object"])).toThrow("CDP_METHOD_DENIED")
    expect(() => assertCdpCommandAllowed("target.getTargetInfo", { targetId: "foreign" })).toThrow("CDP_METHOD_DENIED")
    expect(() =>
      assertCdpCommandAllowed("target.setAutoAttach", { filter: [{ type: "Page", exclude: false }] }),
    ).toThrow("CDP_METHOD_DENIED")
  })

  test("blocks Page.navigate to restricted browser/extension URLs", () => {
    for (const url of [
      "chrome://extensions",
      "chrome-extension://nlcijaokigjjfdofpodlpjfbkhhdkelm/settings.html",
      "chrome-untrusted://terminal",
      "devtools://devtools/bundled/inspector.html",
      "edge://settings",
      "brave://settings",
      "view-source:https://example.com",
    ]) {
      expect(() => assertCdpCommandAllowed("Page.navigate", { url })).toThrow("TAB_RESTRICTED")
    }
  })

  test("allows legitimate browser automation CDP commands", () => {
    const allowed: Array<[string, Record<string, unknown> | undefined]> = [
      ["Page.navigate", { url: "https://example.com" }],
      ["Page.captureScreenshot", { format: "png" }],
      ["Accessibility.getFullAXTree", {}],
      ["DOM.getDocument", { depth: -1 }],
      ["Input.dispatchMouseEvent", { type: "mousePressed", x: 10, y: 20 }],
      ["Network.enable", {}],
      ["Runtime.evaluate", { expression: "1 + 1" }],
      ["Emulation.setFocusEmulationEnabled", { enabled: true }],
      ["IO.read", { handle: "stream-1" }],
    ]
    for (const [method, params] of allowed) {
      expect(() => assertCdpCommandAllowed(method, params)).not.toThrow()
    }
  })
})

describe("cross-origin child target isolation", () => {
  test("isAllowedChildTargetUrl allows same-origin and about:blank/about:srcdoc only", () => {
    expect(isAllowedChildTargetUrl("https://app.example/frame", "https://app.example/main")).toBe(true)
    expect(isAllowedChildTargetUrl("blob:https://app.example/123", "https://app.example/main")).toBe(true)
    expect(isAllowedChildTargetUrl("about:blank", "https://app.example/main")).toBe(true)
    expect(isAllowedChildTargetUrl("about:srcdoc", "https://app.example/main")).toBe(true)
    expect(isAllowedChildTargetUrl("about:blank#frag", "http://127.0.0.1:8080/app")).toBe(true)

    expect(isAllowedChildTargetUrl("https://evil.example/frame", "https://app.example/main")).toBe(false)
    expect(isAllowedChildTargetUrl("http://app.example/frame", "https://app.example/main")).toBe(false)
    expect(isAllowedChildTargetUrl("https://sub.app.example/frame", "https://app.example/main")).toBe(false)
    expect(isAllowedChildTargetUrl("chrome://settings", "https://app.example/main")).toBe(false)
    expect(isAllowedChildTargetUrl("chrome-extension://abc/x.html", "https://app.example/main")).toBe(false)
    expect(isAllowedChildTargetUrl("devtools://devtools/x.html", "https://app.example/main")).toBe(false)
    expect(isAllowedChildTargetUrl("edge://settings", "https://app.example/main")).toBe(false)
    expect(isAllowedChildTargetUrl("brave://settings", "https://app.example/main")).toBe(false)
    expect(isAllowedChildTargetUrl("chrome-untrusted://x", "https://app.example/main")).toBe(false)
    expect(isAllowedChildTargetUrl("file:///etc/passwd", "https://app.example/main")).toBe(false)
    expect(isAllowedChildTargetUrl("data:text/html,<script>", "https://app.example/main")).toBe(false)
    expect(isAllowedChildTargetUrl("", "https://app.example/main")).toBe(false)
    expect(isAllowedChildTargetUrl(undefined, "https://app.example/main")).toBe(false)
  })

  test("auto-detaches & drops cross-origin child targets and blocks commands on disallowed or unknown sessionIds", async () => {
    stub.state.tabs.clear()
    stub.state.windows.clear()
    const win = await stub.chrome.windows.create({ url: "https://app.example/dashboard" })
    const tabId = win.tabs[0]!.id
    const sentCdp: Array<{ method: string; params: unknown }> = []
    const dbg = stub.chrome.debugger as unknown as { sendCommand: (d: unknown, m: string, p?: unknown) => Promise<unknown> }
    const origSend = dbg.sendCommand
    dbg.sendCommand = async (_d, m, p) => {
      sentCdp.push({ method: m, params: p })
      return {}
    }
    try {
      const log = createAgentRelayLog()
      const policy = createCdpPolicy({ log })

      // Cross-origin iframe attach is auto-detached & dropped
      const evilRes = await policy.handleEvent(tabId, undefined, "Target.attachedToTarget", {
        sessionId: "sid-evil",
        targetInfo: { targetId: "t-evil", type: "iframe", url: "https://evil.example/steal" },
      })
      expect(evilRes.forward).toBe(false)
      expect(sentCdp).toContainEqual({ method: "Target.detachFromTarget", params: { sessionId: "sid-evil" } })
      expect((await log.entries()).some((e) => e.event === "cdp.crossOriginDetached")).toBe(true)

      // Events from the blocked session are also dropped
      expect((await policy.handleEvent(tabId, "sid-evil", "Runtime.consoleAPICalled", {})).forward).toBe(false)
      // Unexposed target detach is dropped cleanly
      expect((await policy.handleEvent(tabId, undefined, "Target.detachedFromTarget", { sessionId: "sid-evil" })).forward).toBe(false)

      // Command targeting blocked or unknown sessionId fails closed
      expect(() =>
        policy.assertCommand("DOM.getDocument", {}, { tabId, sessionId: "sid-evil", tabUrl: "https://app.example/dashboard" }),
      ).toThrow("CDP_CROSS_ORIGIN_TARGET_DENIED")
      expect(() =>
        policy.assertCommand("DOM.getDocument", {}, { tabId, sessionId: "unknown-sid", tabUrl: "https://app.example/dashboard" }),
      ).toThrow("CDP_CROSS_ORIGIN_TARGET_DENIED")

      // Same-origin iframe attach succeeds and permits commands
      const goodRes = await policy.handleEvent(tabId, undefined, "Target.attachedToTarget", {
        sessionId: "sid-good",
        targetInfo: { targetId: "t-good", type: "iframe", url: "https://app.example/subframe" },
      })
      expect(goodRes.forward).toBe(true)
      expect(() =>
        policy.assertCommand("DOM.getDocument", {}, { tabId, sessionId: "sid-good", tabUrl: "https://app.example/dashboard" }),
      ).not.toThrow()

      // If the top-level tab navigates away, the lingering child session is revoked & detached
      expect(() =>
        policy.assertCommand("DOM.getDocument", {}, { tabId, sessionId: "sid-good", tabUrl: "https://other.example/new" }),
      ).toThrow("CDP_CROSS_ORIGIN_TARGET_DENIED")
      expect(() =>
        policy.assertCommand("DOM.getDocument", {}, { tabId, sessionId: "sid-good", tabUrl: "https://app.example/dashboard" }),
      ).toThrow("CDP_CROSS_ORIGIN_TARGET_DENIED")
    } finally {
      dbg.sendCommand = origSend
    }
  })
})

describe("sanitizeCdpEvent (cookie & credential redaction)", () => {
  test("redacts cookie, set-cookie, authorization, proxy-authorization headers and strips cookie arrays without mutating input", () => {
    const rawExtraReq = {
      requestId: "r1",
      associatedCookies: [{ cookie: { name: "sid", value: "secret-httponly", httpOnly: true }, blockedReasons: [] }],
      headers: {
        Cookie: "sid=secret-httponly; csrf=abc",
        Authorization: "Bearer super-secret",
        "Proxy-Authorization": "Basic dXNlcjpwYXNz",
        "X-Request-Id": "req-42",
      },
    }
    const cleanReq = sanitizeCdpEvent("Network.requestWillBeSentExtraInfo", rawExtraReq) as Record<string, unknown>
    expect(cleanReq.associatedCookies).toEqual([])
    expect(cleanReq.headers).toEqual({
      Cookie: "[REDACTED]",
      Authorization: "[REDACTED]",
      "Proxy-Authorization": "[REDACTED]",
      "X-Request-Id": "req-42",
    })
    // Original object untouched
    expect((rawExtraReq.associatedCookies as unknown[]).length).toBe(1)
    expect(rawExtraReq.headers.Cookie).toBe("sid=secret-httponly; csrf=abc")

    const rawExtraRes = {
      requestId: "r1",
      blockedCookies: [{ cookieLine: "sid=bad", blockedReasons: ["SecureOnly"] }],
      exemptedCookies: [{ cookie: { name: "sid", value: "exempt" }, exemptedReason: "SameSite" }],
      headers: {
        "Set-Cookie": "sid=secret-httponly; HttpOnly; Secure",
        "content-type": "application/json",
      },
      headersText: "HTTP/1.1 200 OK\r\nSet-Cookie: sid=secret-httponly; HttpOnly\r\nContent-Type: application/json\r\n\r\n",
    }
    const cleanRes = sanitizeCdpEvent("Network.responseReceivedExtraInfo", rawExtraRes) as Record<string, unknown>
    expect(cleanRes.blockedCookies).toEqual([])
    expect(cleanRes.exemptedCookies).toEqual([])
    expect(cleanRes.headers).toEqual({
      "Set-Cookie": "[REDACTED]",
      "content-type": "application/json",
    })
    expect(cleanRes.headersText).toBe("HTTP/1.1 200 OK\r\nSet-Cookie: [REDACTED]\r\nContent-Type: application/json\r\n\r\n")

    const rawResp = {
      requestId: "r2",
      response: {
        url: "https://app.example/api",
        status: 200,
        headers: { "set-cookie": "a=1; HttpOnly", "cache-control": "no-store" },
        requestHeaders: { cookie: "a=1", authorization: "Bearer tok", accept: "*/*" },
      },
    }
    const cleanResp = sanitizeCdpEvent("Network.responseReceived", rawResp) as { response: Record<string, unknown> }
    expect(cleanResp.response.headers).toEqual({ "set-cookie": "[REDACTED]", "cache-control": "no-store" })
    expect(cleanResp.response.requestHeaders).toEqual({ cookie: "[REDACTED]", authorization: "[REDACTED]", accept: "*/*" })
  })
})
