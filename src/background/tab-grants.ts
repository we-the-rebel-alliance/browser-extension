export * as TabGrants from "./tab-grants"

import { isJsonObject } from "../agent-relay/protocol"
import { serialQueue } from "./serial"

// Explicit tab-grant registry: agents may attach to or drive ONLY tabs the user explicitly lent via the toolbar
// button (`grantUser`), fresh tabs the extension itself created for an agent (`grantAgent`), or popups opened by an
// already-granted tab (`grantAgent` via popups.ts). Everything else fails closed with `TAB_NOT_GRANTED`.

export type GrantSource = "user" | "agent"

export type TabGrant = {
  readonly source: GrantSource
  readonly url?: string
  readonly grantedAt: number
}

const STORAGE_KEY = "agentRelayTabGrants"
const RESTRICTED_URL = /^(?:chrome|chrome-extension|chrome-untrusted|chrome-search|devtools|edge|brave|opera|vivaldi|view-source):/i

const grants = new Map<number, TabGrant>()
const revokedDuringLoad = new Set<number>()
const writes = serialQueue()
let restored: Promise<void> | undefined

/** Browser internal, extension, and WebUI URLs that agents may never attach to or drive. */
export function isRestrictedTabUrl(url: string | undefined): boolean {
  if (typeof url !== "string") return false
  return RESTRICTED_URL.test(url.trim())
}

function parseGrant(value: unknown): TabGrant | undefined {
  if (!isJsonObject(value)) return undefined
  const source = value.source
  const grantedAt = value.grantedAt
  if ((source !== "user" && source !== "agent") || typeof grantedAt !== "number" || !Number.isFinite(grantedAt))
    return undefined
  const url = typeof value.url === "string" ? value.url : undefined
  return { source, grantedAt, ...(url !== undefined ? { url } : {}) }
}

function persist() {
  return writes(async () => {
    const entries = Object.fromEntries(grants)
    if (Object.keys(entries).length === 0) {
      await chrome.storage.session.remove(STORAGE_KEY).catch(() => undefined)
      return
    }
    await chrome.storage.session.set({ [STORAGE_KEY]: entries }).catch(() => undefined)
  }).catch(() => undefined)
}

async function resolveMissingUrl(tabId: number, entry: TabGrant) {
  const tab = await chrome.tabs.get(tabId).catch(() => undefined)
  if (!tab) return
  const url = tab.url || tab.pendingUrl
  if (!url) return
  if (isRestrictedTabUrl(url)) {
    await revoke(tabId)
    return
  }
  const current = grants.get(tabId)
  if (current === entry && current.url === undefined) {
    grants.set(tabId, { ...current, url })
    await persist()
  }
}

async function loadFromSession(): Promise<void> {
  const stored = (await chrome.storage.session.get(STORAGE_KEY).catch(() => ({}))) as Record<string, unknown>
  const saved = stored[STORAGE_KEY]
  if (!isJsonObject(saved)) return
  let dropped = false
  for (const [key, raw] of Object.entries(saved)) {
    const tabId = Number(key)
    if (!Number.isSafeInteger(tabId) || tabId < 0) {
      dropped = true
      continue
    }
    if (grants.has(tabId) || revokedDuringLoad.has(tabId)) continue
    const entry = parseGrant(raw)
    if (!entry) {
      dropped = true
      continue
    }
    const tab = await chrome.tabs.get(tabId).catch(() => undefined)
    if (!tab) {
      dropped = true
      continue
    }
    const currentUrl = tab.url || tab.pendingUrl
    if (isRestrictedTabUrl(currentUrl)) {
      dropped = true
      continue
    }
    // Verify URL against the stored grant so a reused tab ID never inherits a grant across sessions.
    if (entry.url !== undefined && currentUrl !== entry.url) {
      dropped = true
      continue
    }
    if (!grants.has(tabId) && !revokedDuringLoad.has(tabId)) {
      grants.set(tabId, currentUrl !== undefined && entry.url === undefined ? { ...entry, url: currentUrl } : entry)
    }
  }
  if (dropped) await persist()
}

/** Ensures session-persisted grants have been restored and URL-checked. */
export function ready(): Promise<void> {
  restored ??= loadFromSession()
  return restored
}

/** Re-reads and URL-verifies grants from `chrome.storage.session` (e.g. on service worker restart). */
export async function restore(): Promise<void> {
  revokedDuringLoad.clear()
  restored = loadFromSession()
  await restored
}

/** Records an explicit user grant from a real toolbar click on `tabId`. */
export async function grantUser(tabId: number, url?: string): Promise<void> {
  revokedDuringLoad.delete(tabId)
  const entry: TabGrant = { source: "user", ...(url !== undefined ? { url } : {}), grantedAt: Date.now() }
  grants.set(tabId, entry)
  if (url === undefined) void resolveMissingUrl(tabId, entry)
  await persist()
}

/**
 * Records an agent-tab grant ONLY for a tab the extension itself created (`tabs.create`) or a popup adopted from an
 * already-granted opener (`popups.ts`).
 */
export async function grantAgent(tabId: number, url?: string): Promise<void> {
  revokedDuringLoad.delete(tabId)
  const entry: TabGrant = { source: "agent", ...(url !== undefined ? { url } : {}), grantedAt: Date.now() }
  grants.set(tabId, entry)
  if (url === undefined) void resolveMissingUrl(tabId, entry)
  await persist()
}

/**
 * Restores a grant exclusively for `DebuggerHub.restore()` when Chrome kept our live attachment or an extension
 * reload matched the stored `agentRelayAttached` URL.
 */
export async function restoreFromHub(tabId: number, url?: string, source: GrantSource = "agent"): Promise<void> {
  if (isRestrictedTabUrl(url)) return
  revokedDuringLoad.delete(tabId)
  const existing = grants.get(tabId)
  const entry: TabGrant = existing
    ? { ...existing, ...(url !== undefined ? { url } : {}) }
    : { source, ...(url !== undefined ? { url } : {}), grantedAt: Date.now() }
  grants.set(tabId, entry)
  await persist()
}

/** Immediately revokes any grant for `tabId`. */
export async function revoke(tabId: number): Promise<void> {
  revokedDuringLoad.add(tabId)
  const existed = grants.delete(tabId)
  if (existed) await persist()
}

/** Whether `tabId` currently holds an explicit user or agent-created grant. */
export function isGranted(tabId: number): boolean {
  return grants.has(tabId)
}

/** Returns the current grant record for `tabId`, if granted. */
export function get(tabId: number): TabGrant | undefined {
  return grants.get(tabId)
}

/** Lists all currently granted tab IDs. */
export function grantedTabs(): number[] {
  return Array.from(grants.keys())
}

/** Clears all grants in memory and session storage (for startup cleanup and tests). */
export async function clearAll(): Promise<void> {
  grants.clear()
  revokedDuringLoad.clear()
  restored = Promise.resolve()
  await persist()
}

chrome.tabs.onRemoved.addListener((tabId) => {
  void revoke(tabId)
})

chrome.tabs.onReplaced.addListener((_addedTabId, removedTabId) => {
  void revoke(removedTabId)
})

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (!change.url) return
  const entry = grants.get(tabId)
  if (!entry) return
  if (isRestrictedTabUrl(change.url)) {
    void revoke(tabId)
    return
  }
  grants.set(tabId, { ...entry, url: change.url })
  void persist()
})

chrome.runtime.onStartup.addListener(() => {
  void clearAll()
})
