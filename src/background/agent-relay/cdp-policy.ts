import { isJsonObject, type JsonObject } from "../../agent-relay/protocol"
import { isRestrictedTabUrl } from "../tab-grants"
import type { AgentRelayLog } from "./wire"

// Fail-closed CDP method policy, cross-origin child target isolation, and cookie/credential header redaction
// (Decision 0062 / Gate A7).

const STRICT_METHOD = /^[A-Za-z][A-Za-z0-9]*\.[A-Za-z][A-Za-z0-9]*$/

const DENIED_METHODS = new Set([
  "network.getallcookies",
  "network.getcookies",
  "network.setcookie",
  "network.setcookies",
  "network.deletecookies",
  "network.clearbrowsercookies",
  "network.clearbrowsercache",
  "storage.getcookies",
  "storage.setcookies",
  "storage.clearcookies",
  "storage.cleardatafororigin",
  "storage.cleardataforstoragekey",
  "page.getcookies",
])

const DENIED_DOMAINS = new Set(["browser", "fetch"])

const TARGET_ALLOWED = new Set(["target.setautoattach", "target.detachfromtarget", "target.gettargetinfo"])

const DENIED_AUTO_ATTACH_TYPES = new Set(["browser", "page", "tab", "background_page"])

const DENIED_CHILD_TARGET_TYPES = new Set(["browser", "page", "tab", "background_page"])

const SENSITIVE_NETWORK_EVENTS = new Set([
  "network.requestwillbesentextrainfo",
  "network.responsereceivedextrainfo",
  "network.requestwillbesent",
  "network.responsereceived",
  "network.responsereceivedearlyhints",
  "network.websocketwillsendhandshakerequest",
  "network.websockethandshakeresponsereceived",
])

const SENSITIVE_HEADERS = new Set([
  "cookie",
  "cookie2",
  "set-cookie",
  "set-cookie2",
  "authorization",
  "proxy-authorization",
])

const SENSITIVE_COOKIE_ARRAYS = new Set(["associatedcookies", "blockedcookies", "exemptedcookies"])

const HEADER_OBJECT_KEYS = new Set(["headers", "requestheaders"])

const HEADER_TEXT_KEYS = new Set(["headerstext", "requestheaderstext"])

const REDACTED = "[REDACTED]"
const HEADER_TEXT_LINE = /^([ \t]*(?:cookie2?|set-cookie2?|authorization|proxy-authorization)[ \t]*:).*$/gim

export type ChildSessionRecord = {
  readonly targetId?: string
  readonly url?: string
  readonly type?: string
  readonly exposed?: boolean
  allowed: boolean
}

export type CdpSessionContext = {
  readonly tabId?: number
  readonly sessionId?: string
  readonly tabUrl?: string
  readonly childSessions?: ReadonlyMap<number, ReadonlyMap<string, ChildSessionRecord>>
  readonly childSession?: ChildSessionRecord
}

/**
 * Checks whether a child target URL (iframe / worker) may be exposed under `tabUrl`.
 * Only same-origin URLs or `about:blank` / `about:srcdoc` subframes of `http(s):` (or `about:blank`) tabs are allowed.
 */
export function isAllowedChildTargetUrl(targetUrl: string | undefined, tabUrl: string | undefined): boolean {
  if (typeof targetUrl !== "string" || typeof tabUrl !== "string") return false
  const targetRaw = targetUrl.trim()
  const tabRaw = tabUrl.trim()
  if (!targetRaw || !tabRaw) return false
  if (isRestrictedTabUrl(targetRaw) || isRestrictedTabUrl(tabRaw)) return false

  let targetParsed: URL
  let tabParsed: URL
  try {
    targetParsed = new URL(targetRaw)
    tabParsed = new URL(tabRaw)
  } catch {
    return false
  }

  const targetProtocol = targetParsed.protocol.toLowerCase()
  const tabProtocol = tabParsed.protocol.toLowerCase()

  if (targetProtocol === "about:") {
    const aboutPath = targetParsed.pathname.toLowerCase()
    if (aboutPath !== "blank" && aboutPath !== "srcdoc") return false
    return (
      tabProtocol === "http:" ||
      tabProtocol === "https:" ||
      (tabProtocol === "about:" && tabParsed.pathname.toLowerCase() === "blank")
    )
  }

  if (targetProtocol === "file:" || tabProtocol === "file:") {
    return targetProtocol === "file:" && tabProtocol === "file:" && targetParsed.href === tabParsed.href
  }

  if (targetParsed.origin === "null" || tabParsed.origin === "null") return false
  return targetParsed.origin === tabParsed.origin
}

function validateSetAutoAttachFilter(params: unknown, originalMethod: string) {
  if (params === undefined) return
  if (!isJsonObject(params)) {
    throw new Error(`CDP_METHOD_DENIED: ${originalMethod} params must be an object`)
  }
  const filter = params.filter
  if (filter === undefined) return
  if (!Array.isArray(filter)) {
    throw new Error(`CDP_METHOD_DENIED: ${originalMethod} filter must be an array`)
  }
  for (const entry of filter) {
    if (!isJsonObject(entry)) {
      throw new Error(`CDP_METHOD_DENIED: ${originalMethod} filter entry must be an object`)
    }
    if (entry.exclude !== undefined && typeof entry.exclude !== "boolean") {
      throw new Error(`CDP_METHOD_DENIED: ${originalMethod} filter.exclude must be a boolean`)
    }
    if (entry.type !== undefined) {
      if (typeof entry.type !== "string") {
        throw new Error(`CDP_METHOD_DENIED: ${originalMethod} filter.type must be a string`)
      }
      const targetType = entry.type.trim().toLowerCase()
      if (DENIED_AUTO_ATTACH_TYPES.has(targetType) && entry.exclude !== true) {
        throw new Error(`CDP_METHOD_DENIED: ${originalMethod} cannot include ${targetType} targets`)
      }
    }
  }
}

/**
 * Enforces the fail-closed CDP deny-list, strict `Target.*` allowlist, and child-session origin checks.
 * Rejects invalid, whitespace-padded, cased-bypass, cookie/storage/interception, `Browser.*`, and disallowed `Target.*`
 * commands before `chrome.debugger.sendCommand` can ever be called.
 */
export function assertCdpCommandAllowed(
  method: unknown,
  params?: unknown,
  sessionContext?: CdpSessionContext,
): asserts method is string {
  if (typeof method !== "string" || method.length === 0 || method !== method.trim() || !STRICT_METHOD.test(method)) {
    throw new Error(`CDP_METHOD_DENIED: Invalid CDP method ${JSON.stringify(method)}`)
  }
  if (params !== undefined && !isJsonObject(params)) {
    throw new Error(`CDP_METHOD_DENIED: ${method} params must be an object`)
  }

  const dot = method.indexOf(".")
  const domainLower = method.slice(0, dot).toLowerCase()
  const methodLower = method.toLowerCase()

  if (DENIED_DOMAINS.has(domainLower) || DENIED_METHODS.has(methodLower)) {
    throw new Error(`CDP_METHOD_DENIED: CDP method ${method} is denied`)
  }

  if (domainLower === "target") {
    if (!TARGET_ALLOWED.has(methodLower)) {
      throw new Error(`CDP_METHOD_DENIED: CDP method ${method} is not allowlisted`)
    }
    if (methodLower === "target.gettargetinfo") {
      if (params !== undefined && !isJsonObject(params)) {
        throw new Error(`CDP_METHOD_DENIED: ${method} params must be an object`)
      }
      if (isJsonObject(params) && "targetId" in params && params.targetId !== undefined) {
        throw new Error(`CDP_METHOD_DENIED: ${method} cannot specify targetId`)
      }
    }
    if (methodLower === "target.setautoattach") {
      validateSetAutoAttachFilter(params, method)
    }
  }

  if (methodLower === "page.navigate" && isJsonObject(params) && typeof params.url === "string") {
    if (isRestrictedTabUrl(params.url)) {
      throw new Error(`TAB_RESTRICTED: Navigation to restricted URL is denied`)
    }
  }

  if (sessionContext?.sessionId !== undefined) {
    const sid = sessionContext.sessionId
    if (typeof sid !== "string" || sid.length === 0) {
      throw new Error("CDP_CROSS_ORIGIN_TARGET_DENIED: Invalid child sessionId")
    }
    const record =
      sessionContext.childSession ??
      (sessionContext.tabId !== undefined ? sessionContext.childSessions?.get(sessionContext.tabId)?.get(sid) : undefined)
    if (!record || !record.allowed) {
      throw new Error(`CDP_CROSS_ORIGIN_TARGET_DENIED: Child session ${sid} is not allowed`)
    }
    if (!isAllowedChildTargetUrl(record.url, sessionContext.tabUrl)) {
      throw new Error(`CDP_CROSS_ORIGIN_TARGET_DENIED: Child session ${sid} origin does not match tab origin`)
    }
  }
}

function redactHeadersObject(value: unknown): JsonObject {
  if (!isJsonObject(value)) return {}
  const out: Record<string, JsonObject[string]> = {}
  for (const [key, val] of Object.entries(value)) {
    out[key] = SENSITIVE_HEADERS.has(key.trim().toLowerCase()) ? REDACTED : (cloneSanitized(val, "") as JsonObject[string])
  }
  return out
}

function redactHeaderText(text: string): string {
  return text.replace(HEADER_TEXT_LINE, `$1 ${REDACTED}`)
}

function cloneSanitized(value: unknown, parentKeyLower: string): unknown {
  if (value === null || typeof value !== "object") return value
  if (Array.isArray(value)) {
    if (SENSITIVE_COOKIE_ARRAYS.has(parentKeyLower)) return []
    return value.map((item) => cloneSanitized(item, ""))
  }
  const out: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(value)) {
    const lower = key.toLowerCase()
    if (SENSITIVE_COOKIE_ARRAYS.has(lower) && Array.isArray(val)) {
      out[key] = []
    } else if (HEADER_OBJECT_KEYS.has(lower) && isJsonObject(val)) {
      out[key] = redactHeadersObject(val)
    } else if (HEADER_TEXT_KEYS.has(lower) && typeof val === "string") {
      out[key] = redactHeaderText(val)
    } else {
      out[key] = cloneSanitized(val, lower)
    }
  }
  return out
}

/**
 * Deep-clones and redacts cookie/credential headers and cookie lists from CDP `Network.*` events before they leave the
 * extension over the relay WebSocket.
 */
export function sanitizeCdpEvent(method: string, params: JsonObject | undefined): JsonObject | undefined {
  if (typeof method !== "string" || !SENSITIVE_NETWORK_EVENTS.has(method.trim().toLowerCase())) {
    return params
  }
  if (!params) return {}
  return cloneSanitized(params, "") as JsonObject
}

export type CdpPolicy = ReturnType<typeof createCdpPolicy>

/** Tracks verified child target sessions per tab and enforces cross-origin child target isolation + event redaction. */
export function createCdpPolicy(deps: { readonly log?: AgentRelayLog } = {}) {
  const childSessions = new Map<number, Map<string, ChildSessionRecord>>()

  const tabMap = (tabId: number) => {
    let map = childSessions.get(tabId)
    if (!map) {
      map = new Map<string, ChildSessionRecord>()
      childSessions.set(tabId, map)
    }
    return map
  }

  const bestEffortDetach = (tabId: number, sessionId: string) => {
    void chrome.debugger.sendCommand({ tabId }, "Target.detachFromTarget", { sessionId }).catch(() => undefined)
  }

  const clearTab = (tabId: number) => {
    childSessions.delete(tabId)
  }

  const onDetached = (tabId: number, sessionId?: string) => {
    if (sessionId === undefined) {
      childSessions.delete(tabId)
      return
    }
    const map = childSessions.get(tabId)
    if (!map) return
    map.delete(sessionId)
    if (map.size === 0) childSessions.delete(tabId)
  }

  const handleEvent = async (
    tabId: number,
    sourceSessionId: string | undefined,
    method: string,
    params: JsonObject | undefined,
  ): Promise<{ forward: boolean; params?: JsonObject }> => {
    const methodLower = typeof method === "string" ? method.trim().toLowerCase() : ""

    // Gate any event emitted inside a child session: drop if unknown or disallowed.
    if (sourceSessionId !== undefined) {
      const entry = childSessions.get(tabId)?.get(sourceSessionId)
      if (!entry || !entry.allowed) {
        return { forward: false }
      }
    }

    if (methodLower === "target.attachedtotarget") {
      const childSid = typeof params?.sessionId === "string" ? params.sessionId : undefined
      const targetInfo = isJsonObject(params?.targetInfo) ? params.targetInfo : undefined
      const targetId = typeof targetInfo?.targetId === "string" ? targetInfo.targetId : undefined
      const targetUrl = typeof targetInfo?.url === "string" ? targetInfo.url : undefined
      const targetType = typeof targetInfo?.type === "string" ? targetInfo.type : undefined

      if (!childSid) return { forward: false }

      const tab = await chrome.tabs.get(tabId).catch(() => undefined)
      const tabUrl = tab?.url || tab?.pendingUrl
      const typeAllowed = !targetType || !DENIED_CHILD_TARGET_TYPES.has(targetType.trim().toLowerCase())
      const urlAllowed = isAllowedChildTargetUrl(targetUrl, tabUrl)
      const allowed = typeAllowed && urlAllowed

      tabMap(tabId).set(childSid, {
        ...(targetId !== undefined ? { targetId } : {}),
        ...(targetUrl !== undefined ? { url: targetUrl } : {}),
        ...(targetType !== undefined ? { type: targetType } : {}),
        exposed: allowed,
        allowed,
      })

      if (!allowed) {
        bestEffortDetach(tabId, childSid)
        deps.log?.add("cdp.crossOriginDetached", {
          tabId,
          sessionId: childSid,
          ...(targetType ? { type: targetType } : {}),
          ...(targetUrl ? { url: targetUrl } : {}),
          ...(tabUrl ? { tabUrl } : {}),
        })
        return { forward: false }
      }

      return { forward: true, params: params ?? {} }
    }

    if (methodLower === "target.targetinfochanged") {
      const targetInfo = isJsonObject(params?.targetInfo) ? params.targetInfo : undefined
      const targetId = typeof targetInfo?.targetId === "string" ? targetInfo.targetId : undefined
      const newUrl = typeof targetInfo?.url === "string" ? targetInfo.url : undefined
      const newType = typeof targetInfo?.type === "string" ? targetInfo.type : undefined
      const map = childSessions.get(tabId)
      if (map && targetId) {
        const tab = await chrome.tabs.get(tabId).catch(() => undefined)
        const tabUrl = tab?.url || tab?.pendingUrl
        for (const [sid, entry] of map.entries()) {
          if (entry.targetId !== targetId) continue
          const typeAllowed = !newType || !DENIED_CHILD_TARGET_TYPES.has(newType.trim().toLowerCase())
          const urlAllowed = isAllowedChildTargetUrl(newUrl, tabUrl)
          if (!typeAllowed || !urlAllowed) {
            entry.allowed = false
            bestEffortDetach(tabId, sid)
            deps.log?.add("cdp.crossOriginDetached", {
              tabId,
              sessionId: sid,
              ...(newUrl ? { url: newUrl } : {}),
              ...(tabUrl ? { tabUrl } : {}),
            })
            return { forward: false }
          }
          map.set(sid, {
            ...entry,
            ...(newUrl !== undefined ? { url: newUrl } : {}),
            ...(newType !== undefined ? { type: newType } : {}),
          })
        }
      }
      return { forward: true, params: params ?? {} }
    }

    if (methodLower === "target.detachedfromtarget") {
      const childSid = typeof params?.sessionId === "string" ? params.sessionId : undefined
      if (childSid) {
        const map = childSessions.get(tabId)
        const existing = map?.get(childSid)
        if (map) {
          map.delete(childSid)
          if (map.size === 0) childSessions.delete(tabId)
        }
        // Do not forward detach for a child target whose attach event was never exposed to the relay.
        if (existing && existing.exposed === false) {
          return { forward: false }
        }
      }
      return { forward: true, params: params ?? {} }
    }

    return { forward: true, params: sanitizeCdpEvent(method, params) ?? {} }
  }

  const assertCommand = (
    method: unknown,
    params: unknown,
    ctx: { readonly tabId: number; readonly sessionId?: string; readonly tabUrl?: string },
  ): string => {
    const childSession = ctx.sessionId !== undefined ? childSessions.get(ctx.tabId)?.get(ctx.sessionId) : undefined
    try {
      assertCdpCommandAllowed(method, params, {
        tabId: ctx.tabId,
        ...(ctx.sessionId !== undefined ? { sessionId: ctx.sessionId } : {}),
        ...(ctx.tabUrl !== undefined ? { tabUrl: ctx.tabUrl } : {}),
        ...(childSession !== undefined ? { childSession } : {}),
      })
      return method
    } catch (error) {
      if (
        ctx.sessionId !== undefined &&
        childSession?.allowed &&
        error instanceof Error &&
        error.message.startsWith("CDP_CROSS_ORIGIN_TARGET_DENIED")
      ) {
        // Top-level tab navigated away from the child target's origin: revoke and detach stale child session.
        childSession.allowed = false
        bestEffortDetach(ctx.tabId, ctx.sessionId)
        deps.log?.add("cdp.crossOriginDetached", {
          tabId: ctx.tabId,
          sessionId: ctx.sessionId,
          ...(childSession.url ? { url: childSession.url } : {}),
          ...(ctx.tabUrl ? { tabUrl: ctx.tabUrl } : {}),
        })
      }
      throw error
    }
  }

  return {
    childSessions: childSessions as ReadonlyMap<number, ReadonlyMap<string, ChildSessionRecord>>,
    handleEvent,
    assertCommand,
    onDetached,
    clearTab,
  }
}
