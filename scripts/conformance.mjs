#!/usr/bin/env bun
/**
 * Live protocol-v3 conformance suite against the pinned upstream relay binary (upstream.pin).
 *
 * Leg A (always runs):
 *   Verifies SHA-256 of the pinned relay binary, launches a real isolated relay with
 *   <envPrefix>EXTENSION_ORIGINS, <envPrefix>STORE_ID, <envPrefix>PORT, <envPrefix>AUTO_UPDATE=off,
 *   <envPrefix>HUMAN_INPUT=0, <envPrefix>TOOLS=plain, pairs our extension worker over a real WebSocket
 *   with `relay-pairing.json` + ECDH P-256 + HMAC token reconnect, and tests `settings` + `status`.
 *
 * Leg B (runs when Chromium / Chrome for Testing is available, or with --download-chrome):
 *   Launches Chromium with `--load-extension=<dist/<brand>/unpacked>` and runs real MCP tool calls
 *   (`status`, `navigate`, `snapshot`, `fill`, `click`, `tabs` group/options, `handoff` card + Continue click,
 *   `net-quiet` settle, `tabs` close + `tabs.cleanup`).
 *
 * Usage:
 *   bun scripts/conformance.mjs [--brand brands/<id>.json] [--download-chrome] [--require-chrome] [--skip-relay-download]
 */
import { execFileSync, spawn, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import net from "node:net"
import os from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"
import { listBrandFiles, loadBrand, ROOT } from "./brand-util.mjs"
import { buildBrand } from "./build.mjs"

const pin = JSON.parse(readFileSync(join(ROOT, "upstream.pin"), "utf8"))
const ENV_PREFIX = pin.relay.envPrefix

function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex")
}

function fileMatches(file, expected) {
  try {
    return statSync(file).size === expected.bytes && sha256File(file) === expected.sha256
  } catch {
    return false
  }
}

async function downloadVerified(url, dest, expected, label) {
  mkdirSync(join(dest, ".."), { recursive: true })
  const temp = `${dest}.${process.pid}.tmp`
  const response = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(10 * 60_000) })
  if (!response.ok) throw new Error(`${label}: HTTP ${response.status} from ${url}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length !== expected.bytes) throw new Error(`${label}: expected ${expected.bytes} bytes, got ${bytes.length}`)
  const digest = createHash("sha256").update(bytes).digest("hex")
  if (digest !== expected.sha256) throw new Error(`${label}: SHA-256 mismatch (got ${digest}, expected ${expected.sha256})`)
  writeFileSync(temp, bytes)
  execFileSync("mv", [temp, dest])
}

async function ensureRelayBinary(cacheDir, skipDownload) {
  const target = pin.relay.targets["linux-x64"]
  const binPath = process.env.RELAY_BIN || join(cacheDir, `relay-${pin.relay.version}`, "relay")
  if (fileMatches(binPath, target)) return binPath
  if (skipDownload) return undefined
  const tgzPath = join(cacheDir, `relay-${pin.relay.version}.tgz`)
  if (!fileMatches(tgzPath, { bytes: target.tgzBytes, sha256: target.tgzSha256 })) {
    console.log(`Downloading pinned relay ${pin.relay.version}...`)
    await downloadVerified(target.url, tgzPath, { bytes: target.tgzBytes, sha256: target.tgzSha256 }, "relay tarball")
  }
  const extractDir = join(cacheDir, `relay-${pin.relay.version}`)
  mkdirSync(extractDir, { recursive: true })
  execFileSync("tar", ["-xzf", tgzPath, "-C", extractDir, "--strip-components=2", "package/bin/browse"])
  execFileSync("mv", [join(extractDir, "browse"), binPath])
  execFileSync("chmod", ["0755", binPath])
  rmSync(tgzPath, { force: true })
  if (!fileMatches(binPath, target)) throw new Error("Extracted relay binary failed SHA-256 verification")
  return binPath
}

function findSystemChrome(cacheDir) {
  const candidates = [
    process.env.CHROME_BIN,
    process.env.CONFORMANCE_CHROME,
    join(cacheDir, `chrome-${pin.chromium.version}`, "chrome-linux64", "chrome"),
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean)
  for (const candidate of candidates) {
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
    } catch {}
  }
  for (const name of ["google-chrome", "chromium", "chromium-browser"]) {
    const which = spawnSync("which", [name], { encoding: "utf8" })
    if (which.status === 0) {
      const found = which.stdout.trim()
      if (found && existsSync(found)) return found
    }
  }
  return undefined
}

async function ensureChromeBinary(cacheDir, downloadChrome) {
  const existing = findSystemChrome(cacheDir)
  if (existing) return existing
  if (!downloadChrome) return undefined
  const target = pin.chromium.targets["linux-x64"]
  const zipPath = join(cacheDir, `chrome-${pin.chromium.version}.zip`)
  const chromeDir = join(cacheDir, `chrome-${pin.chromium.version}`)
  const chromeBin = join(chromeDir, "chrome-linux64", "chrome")
  if (existsSync(chromeBin)) return chromeBin
  if (!fileMatches(zipPath, target)) {
    console.log(`Downloading pinned Chrome for Testing ${pin.chromium.version}...`)
    await downloadVerified(target.url, zipPath, target, "chrome-for-testing")
  }
  mkdirSync(chromeDir, { recursive: true })
  execFileSync("unzip", ["-q", "-o", zipPath, "-d", chromeDir])
  rmSync(zipPath, { force: true })
  if (!existsSync(chromeBin)) throw new Error(`Chrome binary missing after extract: ${chromeBin}`)
  return chromeBin
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer().once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

async function tryBindPort(port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once("error", () => resolve(false))
    server.listen(port, "127.0.0.1", () => {
      server.close(() => resolve(true))
    })
  })
}

async function freeRelayPort(preferred) {
  const candidates = [...new Set([preferred, 19988, 19990, 19991, 19992, 19993, 19994, 19995, 19996, 19997])]
  for (const port of candidates) {
    if (await tryBindPort(port)) return port
  }
  throw new Error(`No free relay-range port available among ${candidates.join(", ")}`)
}

function relayEnv(home, port, extensionId, extra = {}) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith(ENV_PREFIX)))
  return {
    ...clean,
    [`${ENV_PREFIX}HOME`]: home,
    [`${ENV_PREFIX}PORT`]: String(port),
    [`${ENV_PREFIX}EXTENSION_ORIGINS`]: `chrome-extension://${extensionId}`,
    [`${ENV_PREFIX}STORE_ID`]: extensionId,
    [`${ENV_PREFIX}AUTO_UPDATE`]: "off",
    [`${ENV_PREFIX}HUMAN_INPUT`]: "0",
    [`${ENV_PREFIX}TOOLS`]: extra.tools ?? "plain",
    [`${ENV_PREFIX}UPDATE_CHECK`]: "0",
    ...extra.env,
  }
}

async function waitForRelay(port, proc, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline && proc.exitCode === null) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/version`, { signal: AbortSignal.timeout(1000) })
      if (res.ok) return await res.json()
    } catch {}
    await Bun.sleep(100)
  }
  throw new Error(`Relay did not become ready on port ${port}`)
}

function mintPairCode(binPath, env) {
  const res = spawnSync(binPath, ["pair", "--wait-seconds", "1"], { env, encoding: "utf8", timeout: 15_000 })
  const text = `${res.stdout}\n${res.stderr}`
  const match = /Pairing code:\s*([A-Z0-9]{4}-[A-Z0-9]{4})/i.exec(text)
  if (!match) throw new Error(`Failed to mint pairing code from relay CLI:\n${text}`)
  return match[1]
}

class McpClient {
  constructor(binPath, env) {
    this.proc = spawn(binPath, ["mcp"], { env, stdio: ["pipe", "pipe", "pipe"] })
    this.nextId = 1
    this.pending = new Map()
    this.buffer = ""
    this.stderr = ""
    this.proc.stderr.on("data", (chunk) => {
      this.stderr += chunk.toString("utf8")
    })
    this.proc.stdout.on("data", (chunk) => {
      this.buffer += chunk.toString("utf8")
      let idx
      while ((idx = this.buffer.indexOf("\n")) !== -1) {
        const line = this.buffer.slice(0, idx).trim()
        this.buffer = this.buffer.slice(idx + 1)
        if (!line) continue
        try {
          const msg = JSON.parse(line)
          if (typeof msg.id === "number" && this.pending.has(msg.id)) {
            const p = this.pending.get(msg.id)
            this.pending.delete(msg.id)
            clearTimeout(p.timer)
            if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)))
            else p.resolve(msg.result)
          }
        } catch {}
      }
    })
  }
  request(method, params = {}, timeoutMs = 30_000) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`MCP ${method} timed out\n${this.stderr}`))
      }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      this.proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`)
    })
  }
  async initialize() {
    const res = await this.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "browser-extension-conformance", version: "0.1.0" },
    })
    this.proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`)
    return res
  }
  async call(name, args = {}, timeoutMs = 30_000) {
    const res = await this.request("tools/call", { name, arguments: args }, timeoutMs)
    const text = (res.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n")
    let data = res.structuredContent
    if (data === undefined) {
      try {
        data = JSON.parse(text)
      } catch {}
    }
    return { isError: Boolean(res.isError), text, data, raw: res }
  }
  async close() {
    this.proc.kill("SIGTERM")
    await new Promise((r) => setTimeout(r, 150))
  }
}

class BrowserCdp {
  constructor(ws) {
    this.ws = ws
    this.nextId = 1
    this.pending = new Map()
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data))
      if (typeof msg.id === "number" && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        clearTimeout(p.timer)
        if (msg.error) p.reject(new Error(msg.error.message))
        else p.resolve(msg.result)
      }
    })
  }
  static async connect(port) {
    const ver = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(5000) }).then((r) => r.json())
    const ws = new WebSocket(ver.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("CDP open timeout")), 10_000)
      ws.addEventListener("open", () => { clearTimeout(t); resolve() }, { once: true })
      ws.addEventListener("error", () => { clearTimeout(t); reject(new Error("CDP connect error")) }, { once: true })
    })
    return new BrowserCdp(ws)
  }
  send(method, params = {}, sessionId, timeoutMs = 15_000) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`CDP ${method} timed out`)) }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
    })
  }
  close() {
    try { this.ws.close() } catch {}
  }
}

function findNode(node, match) {
  if (match(node)) return node.backendNodeId
  for (const list of [node.children, node.shadowRoots, node.contentDocument ? [node.contentDocument] : undefined]) {
    for (const child of list ?? []) {
      const found = findNode(child, match)
      if (found !== undefined) return found
    }
  }
  return undefined
}

function attr(node, name) {
  const list = node.attributes ?? []
  for (let i = 0; i < list.length; i += 2) if (list[i] === name) return list[i + 1]
  return undefined
}

async function runRelayProtocolLeg(binPath, brandFile) {
  const brand = loadBrand(brandFile, ROOT)
  const distDir = join(ROOT, "dist", brand.id)
  if (!existsSync(join(distDir, "unpacked", "manifest.json"))) buildBrand(brandFile)
  const manifest = JSON.parse(readFileSync(join(distDir, "unpacked", "manifest.json"), "utf8"))
  const extensionId = brand.unpackedExtensionId
  const origin = `chrome-extension://${extensionId}`
  const port = await freePort()
  const work = mkdtempSync(join(os.tmpdir(), "conformance-relay-"))
  const home = join(work, "home")
  mkdirSync(home, { recursive: true })
  const env = relayEnv(home, port, extensionId)
  const relayProc = spawn(binPath, ["serve"], { env, stdio: ["ignore", "pipe", "pipe"] })

  try {
    const ver = await waitForRelay(port, relayProc)
    if (ver.version !== pin.relay.version) {
      throw new Error(`Expected relay version ${pin.relay.version}, got ${ver.version}`)
    }
    const code = mintPairCode(binPath, env)

    // Wire our actual extension background code over a real WebSocket (Origin: chrome-extension://<id>)
    // to prove wire protocol v3 ECDH + relay-pairing.json + HMAC reconnect + settings against the real Rust binary.
    const pairingPayload = JSON.stringify({ code, port })
    const origFetch = globalThis.fetch
    const OrigWs = globalThis.WebSocket
    globalThis.__BROWSER_BRAND__ = brand
    globalThis.__BROWSER_EXT_BUILD__ = `conformance+${brand.id}`

    const { createChrome } = await import("../test/chrome-stub.ts")
    const stub = createChrome()
    stub.chrome.runtime.id = extensionId
    stub.chrome.runtime.getManifest = () => manifest
    stub.chrome.runtime.getURL = (f) => `${origin}/${f.replace(/^\//, "")}`
    globalThis.chrome = stub.chrome
    await stub.chrome.storage.local.set({ agentRelayPort: port })

    globalThis.fetch = async (input, init) => {
      const url = String(input)
      if (url === `${origin}/relay-pairing.json`) return new Response(pairingPayload, { status: 200 })
      return origFetch(input, init)
    }
    const sockets = []
    globalThis.WebSocket = class OriginWebSocket extends OrigWs {
      constructor(url) {
        super(url, { headers: { Origin: origin } })
        sockets.push(this)
        const origSend = this.send.bind(this)
        this.sent = []
        this.send = (data) => {
          this.sent.push(String(data))
          return origSend(data)
        }
      }
    }

    const { probeRelayPort } = await import("../src/agent-relay/probe.ts")
    if ((await probeRelayPort(port)) !== "found") {
      throw new Error(`probeRelayPort(${port}) did not recognize relay /version`)
    }

    const { createAgentRelay } = await import("../src/background/agent-relay.ts")
    const relay = createAgentRelay({ changed: () => {}, badgesChanged: () => {} })

    const waitUntil = async (fn, ms = 10_000) => {
      const end = Date.now() + ms
      while (Date.now() < end) {
        if (await fn()) return
        await Bun.sleep(25)
      }
      throw new Error(`Timed out waiting for condition (status=${relay.state().status})`)
    }

    await waitUntil(() => relay.state().status === "connected")
    const storedAfterPair = await stub.chrome.storage.local.get(["agentRelayTokens", "agentRelaySpentCodes"])
    if (!storedAfterPair.agentRelayTokens?.[`127.0.0.1:${port}`]) {
      throw new Error(`Expected stored token after ECDH pairing, got ${JSON.stringify(storedAfterPair)}`)
    }

    // Verify relay status CLI sees this connected branded browser
    const statusRes = spawnSync(binPath, ["status", "--json"], { env, encoding: "utf8", timeout: 15_000 })
    const statusJson = JSON.parse(statusRes.stdout)
    if (!statusJson.extension?.connected) throw new Error(`Relay status says extension not connected: ${statusRes.stdout}`)
    const firstHello = sockets[0]?.sent.map((m) => JSON.parse(m)).find((m) => m.method === "hello")
    if (firstHello?.params?.pairing?.mode !== "code") {
      throw new Error(`Expected initial hello pairing.mode="code", got ${JSON.stringify(firstHello)}`)
    }

    // Force disconnect and reconnect using the stored HMAC token (no pairing code left)
    const connOutcome = await relay.connectTo("", "")
    if (connOutcome.status !== "connected") {
      throw new Error(`Expected token reconnect status="connected", got ${JSON.stringify(connOutcome)}`)
    }
    await waitUntil(() => relay.state().status === "connected" && relay.state().pairing === "token")
    const secondHello = sockets.at(-1)?.sent.map((m) => JSON.parse(m)).find((m) => m.method === "hello")
    if (secondHello?.params?.pairing?.mode !== "token") {
      throw new Error(`Expected reconnect hello pairing.mode="token", got ${JSON.stringify(secondHello)}`)
    }

    // Verify settings round-trip via MCP against the live extension worker
    const mcp = new McpClient(binPath, env)
    try {
      await mcp.initialize()
      const settingsRes = await mcp.call("settings", { set: { grouping: "session", idleMinutes: 30 } })
      if (settingsRes.isError) throw new Error(`settings call failed: ${settingsRes.text}`)
      const stored = await stub.chrome.storage.local.get(["agentTabsGrouping", "tabCleanupIdleMinutes"])
      if (stored.agentTabsGrouping !== "session" || stored.tabCleanupIdleMinutes !== 30) {
        throw new Error(`Expected updated extension storage, got ${JSON.stringify(stored)}`)
      }
    } finally {
      await mcp.close()
    }

    globalThis.fetch = origFetch
    globalThis.WebSocket = OrigWs
    console.log(`PASS Leg A (${brand.id}): relay v${ver.version} port=${port} id=${extensionId} (ECDH pairing, token reconnect, status, settings)`)
  } finally {
    relayProc.kill("SIGTERM")
    await new Promise((r) => setTimeout(r, 200))
    rmSync(work, { recursive: true, force: true })
  }
}

function startFixtureServer() {
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      const url = new URL(req.url)
      if (url.pathname === "/form") {
        return new Response(
          `<!doctype html><html><body>
            <h1>Conformance Form</h1>
            <label for="name">Name</label>
            <input id="name" type="text" />
            <button type="button" onclick="document.getElementById('out').textContent = document.getElementById('name').value">Save</button>
            <p id="out" role="status"></p>
          </body></html>`,
          { headers: { "content-type": "text/html" } },
        )
      }
      if (url.pathname === "/handoff") {
        return new Response(
          `<!doctype html><html><body><h1>Handoff Page</h1><p id="status">Ready</p></body></html>`,
          { headers: { "content-type": "text/html" } },
        )
      }
      if (url.pathname === "/network") {
        return new Response(
          `<!doctype html><html><body>
            <div id="out">loading</div>
            <script>
              setTimeout(() => {
                fetch('/api/rows').then(r => r.json()).then(d => {
                  document.getElementById('out').textContent = d.rows + ' rows';
                });
              }, 120);
            </script>
          </body></html>`,
          { headers: { "content-type": "text/html" } },
        )
      }
      if (url.pathname === "/api/rows") {
        return Response.json({ rows: 3 })
      }
      return new Response("ok")
    },
  })
}

async function runLiveChromeLeg(binPath, chromeBin, brandFile) {
  const brand = loadBrand(brandFile, ROOT)
  const distDir = join(ROOT, "dist", brand.id)
  if (!existsSync(join(distDir, "unpacked", "manifest.json"))) buildBrand(brandFile)
  const extensionId = brand.unpackedExtensionId
  const origin = `chrome-extension://${extensionId}`
  const port = await freeRelayPort(brand.defaultPort)
  const cdpPort = await freePort()
  const work = mkdtempSync(join(os.tmpdir(), "conformance-chrome-"))
  const home = join(work, "home")
  const extDir = join(work, "unpacked")
  const profileDir = join(work, "chrome-profile")
  mkdirSync(home, { recursive: true })
  mkdirSync(profileDir, { recursive: true })
  cpSync(join(distDir, "unpacked"), extDir, { recursive: true })

  const env = relayEnv(home, port, extensionId)
  const relayProc = spawn(binPath, ["serve"], { env, stdio: ["ignore", "pipe", "pipe"] })
  const fx = startFixtureServer()
  let chromeProc
  let mcp
  let cdp

  try {
    await waitForRelay(port, relayProc)
    const code = mintPairCode(binPath, env)
    writeFileSync(join(extDir, "relay-pairing.json"), JSON.stringify({ code, port }) + "\n", { mode: 0o600 })

    const chromeArgs = [
      `--user-data-dir=${profileDir}`,
      `--remote-debugging-port=${cdpPort}`,
      `--disable-extensions-except=${extDir}`,
      `--load-extension=${extDir}`,
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-timer-throttling",
      "about:blank",
    ]
    chromeProc = spawn(chromeBin, chromeArgs, { stdio: ["ignore", "pipe", "pipe"] })

    // Wait for Chrome CDP + extension connection via MCP status
    mcp = new McpClient(binPath, env)
    await mcp.initialize()

    const deadline = Date.now() + 25_000
    let connected = false
    while (Date.now() < deadline) {
      const st = await mcp.call("status")
      if (!st.isError && (st.data?.connected === true || st.data?.extension?.connected === true)) {
        connected = true
        break
      }
      await Bun.sleep(250)
    }
    if (!connected) throw new Error("Live Chrome extension did not connect via relay-pairing.json within 25s")
    console.log(`  [Chrome] paired via relay-pairing.json (ECDH) and connected (${brand.id})`)

    const baseUrl = `http://127.0.0.1:${fx.port}`

    // 1. navigate + snapshot + fill + click
    const navRes = await mcp.call("navigate", { url: `${baseUrl}/form` })
    if (navRes.isError) throw new Error(`navigate failed: ${navRes.text}`)
    const tabId = navRes.data?.tab
    if (typeof tabId !== "number") throw new Error(`navigate returned no numeric tab id: ${navRes.text}`)

    const snap1 = await mcp.call("snapshot", { tab: tabId })
    if (snap1.isError || !snap1.text.includes("Save")) throw new Error(`snapshot failed: ${snap1.text}`)
    const inputRef = /textbox[^\n]*\[ref=(e\d+)\]/i.exec(snap1.text)?.[1]
    const btnRef = /button\s+"Save"[^\n]*\[ref=(e\d+)\]/i.exec(snap1.text)?.[1]
    if (!inputRef || !btnRef) throw new Error(`Could not locate form refs in snapshot:\n${snap1.text}`)

    const fillRes = await mcp.call("fill", { tab: tabId, ref: inputRef, value: "conformance-ok" })
    if (fillRes.isError) throw new Error(`fill failed: ${fillRes.text}`)
    const clickRes = await mcp.call("click", { tab: tabId, ref: btnRef })
    if (clickRes.isError) throw new Error(`click failed: ${clickRes.text}`)
    const snap2 = await mcp.call("snapshot", { tab: tabId })
    if (!snap2.text.includes("conformance-ok")) throw new Error(`fill+click output missing:\n${snap2.text}`)
    console.log("  [Chrome] navigate, snapshot, fill, click passed")

    // 2. tabs & tabGroups + settings round-trip check via CDP on extension worker
    const setRes = await mcp.call("settings", { set: { grouping: "shared", window: "current" } })
    if (setRes.isError) throw new Error(`settings failed: ${setRes.text}`)
    cdp = await BrowserCdp.connect(cdpPort)
    const targets = (await cdp.send("Target.getTargets")).targetInfos
    const worker = targets.find((t) => t.type === "service_worker" && t.url.startsWith(`${origin}/`))
    if (!worker) throw new Error("Extension service worker target not found over CDP")
    const { sessionId: workerSid } = await cdp.send("Target.attachToTarget", { targetId: worker.targetId, flatten: true })
    const groupRes = await cdp.send(
      "Runtime.evaluate",
      { expression: `(async () => (await chrome.tabGroups.query({})).map(g => g.title))()`, awaitPromise: true, returnByValue: true },
      workerSid,
    )
    const groupTitles = groupRes.result.value
    if (!Array.isArray(groupTitles) || !groupTitles.some((t) => String(t).includes(brand.copy.tabGroupSharedName))) {
      throw new Error(`Expected agent tab group containing "${brand.copy.tabGroupSharedName}", got ${JSON.stringify(groupTitles)}`)
    }
    await cdp.send("Target.detachFromTarget", { sessionId: workerSid }).catch(() => undefined)
    console.log("  [Chrome] tabs & tabGroups verified")

    // 3. handoff card + trusted Continue click via CDP
    await mcp.call("navigate", { tab: tabId, url: `${baseUrl}/handoff` })
    const handoffPromise = mcp.call("handoff", { tab: tabId, message: "Approve conformance", timeoutSeconds: 20 }, 25_000)
    const pageTarget = (await cdp.send("Target.getTargets")).targetInfos.find((t) => t.type === "page" && t.url.includes("/handoff"))
    if (!pageTarget) throw new Error("Handoff page target not found over CDP")
    const { sessionId: pageSid } = await cdp.send("Target.attachToTarget", { targetId: pageTarget.targetId, flatten: true })
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true }, pageSid).catch(() => undefined)
    let clickedContinue = false
    const handoffDeadline = Date.now() + 15_000
    while (Date.now() < handoffDeadline && !clickedContinue) {
      try {
        await cdp.send("Target.activateTarget", { targetId: pageTarget.targetId })
        const { root: docRoot } = await cdp.send("DOM.getDocument", { depth: -1, pierce: true }, pageSid)
        const sourceNodeId = findNode(docRoot, (n) => attr(n, "id") === "source")
        const btnNodeId = findNode(docRoot, (n) => attr(n, "id") === "continue" && n.nodeName === "BUTTON")
        if (sourceNodeId !== undefined && btnNodeId !== undefined) {
          const outer = await cdp.send("DOM.getOuterHTML", { backendNodeId: sourceNodeId }, pageSid).catch(() => ({ outerHTML: "" }))
          if (!String(outer.outerHTML).includes(brand.copy.handoffSourceLabel)) {
            throw new Error(`Expected handoff #source to contain ${brand.copy.handoffSourceLabel}, got ${outer.outerHTML}`)
          }
          const { model } = await cdp.send("DOM.getBoxModel", { backendNodeId: btnNodeId }, pageSid)
          const [x1, y1, , , x3, y3] = model.content
          const x = (x1 + x3) / 2
          const y = (y1 + y3) / 2
          await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }, pageSid)
          await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 }, pageSid)
          await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 }, pageSid)
          clickedContinue = true
          break
        }
      } catch {}
      await Bun.sleep(250)
    }
    await cdp.send("Target.detachFromTarget", { sessionId: pageSid }).catch(() => undefined)
    if (!clickedContinue) throw new Error("Could not find/click handoff card Continue button in closed shadow root")
    const handoffRes = await handoffPromise
    if (handoffRes.isError || handoffRes.data?.outcome !== "continued") {
      throw new Error(`Expected handoff outcome=continued, got ${handoffRes.text}`)
    }
    console.log("  [Chrome] handoff card & Continue click verified")

    // 4. net-quiet on delayed fetch
    await mcp.call("navigate", { tab: tabId, url: `${baseUrl}/network` })
    const waitRes = await mcp.call("wait_for", { tab: tabId, text: "3 rows" })
    if (waitRes.isError) throw new Error(`net-quiet wait_for failed: ${waitRes.text}`)
    console.log("  [Chrome] net-quiet settle verified")

    // 5. tabs close + cleanup
    const closeRes = await mcp.call("tabs", { action: "close", tab: tabId })
    if (closeRes.isError) throw new Error(`tabs close failed: ${closeRes.text}`)
    const afterTabs = await mcp.call("tabs", { action: "list" })
    if (Array.isArray(afterTabs.data?.tabs) && afterTabs.data.tabs.some((t) => t.tab === tabId)) {
      throw new Error(`Closed tab ${tabId} still listed`)
    }
    console.log(`PASS Leg B (${brand.id}): live Chromium E2E against relay ${pin.relay.version}`)
  } finally {
    cdp?.close()
    if (mcp) await mcp.close()
    chromeProc?.kill("SIGTERM")
    relayProc.kill("SIGTERM")
    fx.stop(true)
    await new Promise((r) => setTimeout(r, 250))
    rmSync(work, { recursive: true, force: true })
  }
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      brand: { type: "string" },
      "internal-relay-leg": { type: "string" },
      "download-chrome": { type: "boolean", default: false },
      "require-chrome": { type: "boolean", default: false },
      "skip-relay-download": { type: "boolean", default: false },
      "cache-dir": { type: "string" },
    },
  })

  const cacheDir = values["cache-dir"] || process.env.CONFORMANCE_CACHE_DIR || join(ROOT, ".cache", "conformance")
  const binPath = await ensureRelayBinary(cacheDir, values["skip-relay-download"])
  if (!binPath) {
    console.log("SKIPPED: relay binary not cached and --skip-relay-download set")
    return
  }

  if (values["internal-relay-leg"]) {
    await runRelayProtocolLeg(binPath, values["internal-relay-leg"])
    process.exit(0)
  }

  const brands = values.brand ? [values.brand] : listBrandFiles(ROOT)
  for (const brandFile of brands) {
    const proc = Bun.spawn(
      [process.execPath, fileURLToPath(import.meta.url), "--internal-relay-leg", brandFile, "--cache-dir", cacheDir],
      { cwd: ROOT, stdin: "ignore", stdout: "inherit", stderr: "inherit", env: process.env },
    )
    const code = await proc.exited
    if (code !== 0) {
      throw new Error(`Relay protocol conformance failed for ${brandFile} (exit ${code})`)
    }
  }

  const chromeBin = await ensureChromeBinary(cacheDir, values["download-chrome"])
  if (!chromeBin) {
    const msg = "SKIPPED: live Chromium browser leg (no Chromium binary found; pass --download-chrome or set CHROME_BIN)"
    if (values["require-chrome"]) throw new Error(msg)
    console.log(msg)
    return
  }

  for (const brandFile of brands) {
    await runLiveChromeLeg(binPath, chromeBin, brandFile)
  }
}

if (import.meta.main) {
  await main()
}
