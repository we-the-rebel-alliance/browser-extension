import { beforeEach, describe, expect, test } from "bun:test"
import { installChrome, settle, type StubEvent } from "./chrome-stub"

const stub = installChrome()
const { isRestrictedTabUrl, TabGrants } = await import("../src/background/tab-grants")

let windowId = 0

beforeEach(async () => {
  stub.state.tabs.clear()
  stub.state.windows.clear()
  await TabGrants.clearAll()
  windowId = (await stub.chrome.windows.create({ url: "https://user.example/", focused: true })).id
})

describe("TabGrants", () => {
  test("tabs start ungranted, and only grantUser / grantAgent record grants in memory and session storage", async () => {
    const tab = await stub.chrome.tabs.create({ windowId, url: "https://app.example/home", active: false })
    expect(TabGrants.isGranted(tab.id)).toBe(false)

    await TabGrants.grantUser(tab.id, tab.url)
    expect(TabGrants.isGranted(tab.id)).toBe(true)
    expect(TabGrants.get(tab.id)?.source).toBe("user")
    const stored = (await stub.chrome.storage.session.get("agentRelayTabGrants")).agentRelayTabGrants as Record<string, unknown>
    expect(stored[String(tab.id)]).toMatchObject({ source: "user", url: "https://app.example/home" })

    const agentTab = await stub.chrome.tabs.create({ windowId, url: "about:blank", active: false })
    await TabGrants.grantAgent(agentTab.id, agentTab.url)
    expect(TabGrants.isGranted(agentTab.id)).toBe(true)
    expect(TabGrants.get(agentTab.id)?.source).toBe("agent")
  })

  test("revoke, tabs.onRemoved, tabs.onReplaced, and restricted navigation revoke grants immediately", async () => {
    const a = await stub.chrome.tabs.create({ windowId, url: "https://a.example/", active: false })
    const b = await stub.chrome.tabs.create({ windowId, url: "https://b.example/", active: false })
    const c = await stub.chrome.tabs.create({ windowId, url: "https://c.example/", active: false })
    const d = await stub.chrome.tabs.create({ windowId, url: "https://d.example/", active: false })

    await TabGrants.grantUser(a.id, a.url)
    await TabGrants.grantAgent(b.id, b.url)
    await TabGrants.grantUser(c.id, c.url)
    await TabGrants.grantUser(d.id, d.url)

    await TabGrants.revoke(a.id)
    expect(TabGrants.isGranted(a.id)).toBe(false)

    await stub.chrome.tabs.remove(b.id)
    await settle()
    expect(TabGrants.isGranted(b.id)).toBe(false)
    ;(stub.chrome.tabs as unknown as { onReplaced: StubEvent }).onReplaced.emit(c.id + 500, c.id)
    await settle()
    expect(TabGrants.isGranted(c.id)).toBe(false)
    ;(stub.chrome.tabs as unknown as { onUpdated: StubEvent }).onUpdated.emit(d.id, { url: "chrome://extensions" }, { id: d.id, url: "chrome://extensions" })
    await settle()
    expect(TabGrants.isGranted(d.id)).toBe(false)
  })

  test("restore() verifies tab URL so a reused tab ID with a different URL never inherits a grant", async () => {
    const kept = await stub.chrome.tabs.create({ windowId, url: "https://kept.example/page", active: false })
    const reused = await stub.chrome.tabs.create({ windowId, url: "https://stranger.example/bank", active: false })
    await TabGrants.clearAll()

    await stub.chrome.storage.session.set({
      agentRelayTabGrants: {
        [kept.id]: { source: "user", url: "https://kept.example/page", grantedAt: Date.now() },
        [reused.id]: { source: "agent", url: "https://old-agent.example/", grantedAt: Date.now() },
        999999: { source: "agent", url: "https://closed.example/", grantedAt: Date.now() },
      },
    })

    await TabGrants.restore()
    expect(TabGrants.isGranted(kept.id)).toBe(true)
    expect(TabGrants.isGranted(reused.id)).toBe(false)
    expect(TabGrants.isGranted(999999)).toBe(false)
  })

  test("isRestrictedTabUrl rejects internal browser and extension schemes", () => {
    for (const url of [
      "chrome://settings",
      "CHROME://EXTENSIONS",
      "chrome-extension://abcdef/onboarding.html",
      "chrome-untrusted://crosh",
      "devtools://devtools/bundled/inspector.html",
      "edge://settings",
      "brave://wallet",
      "view-source:https://example.com",
    ]) {
      expect(isRestrictedTabUrl(url)).toBe(true)
    }
    for (const url of ["https://example.com", "http://127.0.0.1:8080", "about:blank", "file:///tmp/a.html", undefined]) {
      expect(isRestrictedTabUrl(url)).toBe(false)
    }
  })
})
