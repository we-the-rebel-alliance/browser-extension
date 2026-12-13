import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import { dirname, join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

export function extensionIdOf(key) {
  if (typeof key !== "string" || !key.trim()) return undefined
  try {
    const digest = createHash("sha256").update(Buffer.from(key, "base64")).digest()
    let id = ""
    for (let i = 0; i < 16; i++) {
      id += String.fromCharCode(97 + (digest[i] >> 4)) + String.fromCharCode(97 + (digest[i] & 15))
    }
    return id
  } catch {
    return undefined
  }
}

export function loadBrand(brandFile, root = ROOT) {
  const resolved = brandFile.startsWith("/") ? brandFile : join(root, brandFile)
  if (!existsSync(resolved)) throw new Error(`Brand file not found: ${brandFile}`)
  const data = JSON.parse(readFileSync(resolved, "utf8"))
  validateBrand(data, resolved, root)
  const unpackedExtensionId = extensionIdOf(data.unpackedKey)
  if (!unpackedExtensionId) throw new Error(`${brandFile}: unpackedKey did not produce a valid extension ID`)
  return { ...data, unpackedExtensionId }
}

export function validateBrand(data, label = "brand", root = ROOT) {
  const schema = JSON.parse(readFileSync(join(root, "brands", "schema.json"), "utf8"))
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`${label}: ${msg}`)
  }
  assert(data && typeof data === "object" && !Array.isArray(data), "must be a JSON object")
  for (const field of schema.required) {
    assert(data[field] !== undefined && data[field] !== null, `missing required field "${field}"`)
  }
  assert(/^[a-z][a-z0-9-]{1,31}$/.test(data.id), `invalid id ${JSON.stringify(data.id)}`)
  assert(typeof data.name === "string" && data.name.length >= 1 && data.name.length <= 45, "invalid name")
  assert(typeof data.shortName === "string" && data.shortName.length >= 1 && data.shortName.length <= 20, "invalid shortName")
  assert(typeof data.description === "string" && data.description.length <= 132, "description exceeds 132 chars")
  assert(Number.isInteger(data.defaultPort) && data.defaultPort >= 1024 && data.defaultPort <= 65535, "invalid defaultPort")
  assert(typeof data.unpackedKey === "string" && data.unpackedKey.length >= 100, "invalid unpackedKey")
  assert(typeof data.cli === "object" && data.cli !== null, "cli must be an object")
  for (const k of schema.properties.cli.required) {
    assert(typeof data.cli[k] === "string" && data.cli[k].length > 0, `cli.${k} must be a non-empty string`)
  }
  assert(typeof data.copy === "object" && data.copy !== null, "copy must be an object")
  for (const k of schema.properties.copy.required) {
    assert(typeof data.copy[k] === "string" && data.copy[k].length > 0, `copy.${k} must be a non-empty string`)
  }
  assert(typeof data.store === "object" && data.store !== null, "store must be an object")
  for (const k of schema.properties.store.required) {
    assert(typeof data.store[k] === "string" && data.store[k].length > 0, `store.${k} must be a non-empty string`)
  }
  assert(data.store.summary.length <= 132, "store.summary exceeds 132 chars")
  assert(typeof data.icons === "object" && data.icons !== null, "icons must be an object")
  for (const k of schema.properties.icons.required) {
    assert(typeof data.icons[k] === "string" && data.icons[k].length > 0, `icons.${k} must be a non-empty string`)
  }
  for (const fileKey of ["svg", "16", "32", "48", "128"]) {
    const iconPath = join(root, data.icons.dir, data.icons[fileKey])
    assert(existsSync(iconPath) && statSync(iconPath).isFile(), `missing icon file ${data.icons.dir}/${data.icons[fileKey]}`)
  }
  const paletteKeys = schema.$defs.palette.required
  for (const scheme of ["dark", "light"]) {
    const p = data.theme?.[scheme]
    assert(p && typeof p === "object", `theme.${scheme} missing`)
    for (const key of paletteKeys) {
      assert(typeof p[key] === "string" && p[key].length > 0, `theme.${scheme}.${key} must be a non-empty string`)
    }
  }
}

export function listBrandFiles(root = ROOT) {
  const dir = join(root, "brands")
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json") && entry.name !== "schema.json")
    .map((entry) => `brands/${entry.name}`)
    .sort()
}

export function buildThemeCss(brand) {
  const vars = (p) =>
    [
      ["--ui-bg-base", p.bgBase],
      ["--ui-bg-deep", p.bgDeep],
      ["--ui-bg-layer-01", p.bgLayer01],
      ["--ui-bg-layer-02", p.bgLayer02],
      ["--ui-bg-inverse", p.bgInverse],
      ["--ui-bg-button-neutral", p.bgButtonNeutral],
      ["--ui-bg-button-contrast", p.bgButtonContrast],
      ["--ui-text-base", p.textBase],
      ["--ui-text-muted", p.textMuted],
      ["--ui-text-faint", p.textFaint],
      ["--ui-text-inverse", p.textInverse],
      ["--ui-text-contrast", p.textContrast],
      ["--ui-text-accent", p.textAccent],
      ["--ui-text-accent-hover", p.textAccentHover],
      ["--ui-border-base", p.borderBase],
      ["--ui-border-muted", p.borderMuted],
      ["--ui-border-strong", p.borderStrong],
      ["--ui-border-focus", p.borderFocus],
      ["--ui-border-inverse", p.borderInverse],
      ["--ui-icon-muted", p.iconMuted],
      ["--ui-state-success-fg", p.stateSuccessFg],
      ["--ui-state-warning-fg", p.stateWarningFg],
      ["--ui-state-warning-bg", p.stateWarningBg],
      ["--ui-state-warning-border", p.stateWarningBorder],
      ["--ui-state-danger-fg", p.stateDangerFg],
      ["--ui-overlay-hover", p.overlayHover],
      ["--ui-overlay-contrast-hover", p.overlayContrastHover],
      ["--ui-overlay-contrast-pressed", p.overlayContrastPressed],
    ]
      .map(([k, v]) => `${k}:${v}`)
      .join(";")
  return `:root[data-color-scheme="dark"]{${vars(brand.theme.dark)}}\n:root[data-color-scheme="light"]{${vars(brand.theme.light)}}`
}

export function renderStoreListing(brand, version) {
  return `# Store listing — ${brand.name}

Package version: \`${version}\`

## Store listing

**Name:** ${brand.name}

**Summary (132 chars max):**
${brand.store.summary}

**Category:** ${brand.store.category}

**Homepage URL:** ${brand.homepageUrl}

**Support URL:** ${brand.supportUrl}

**Description:**
${brand.name} lets your AI agent use your real browser: ${brand.cli.agentHint}

- Agents open their own tabs in the background, grouped in "${brand.copy.tabGroupSharedName}" at the start of your tab strip so they stay out of your way. You can choose a separate window, a group per task, or no grouping in ${brand.shortName}'s settings. Idle agent tabs close automatically after 10 minutes (or your configured interval).
- Want an agent to use a tab you already have open? Click the ${brand.shortName} toolbar button on that tab. Click again to take control back at any time.
- Hand off when it is your turn: logins, 2FA, passkeys, and payments stay with you, then click Continue so the agent resumes.
- Agents click, type, read pages, take screenshots, capture network activity, and record the tab when asked.

Set it up once: ask your agent or run:
\`${brand.cli.installCommand}\`
(on Windows: \`${brand.cli.installPowerShellCommand}\`).

Everything stays between your browser and your paired relay (default local port \`${brand.defaultPort}\`). This extension runs no external server of its own.

## Privacy

**Single purpose:**
Let the user's AI agent (through a locally paired protocol-v3 relay) drive and inspect browser tabs at the user's request.

**Permission justifications:**
- \`debugger\`: Lets the user's agent drive tabs it opened or tabs the user explicitly shared via the toolbar button (click, type, navigate, screenshot, snapshot).
- \`tabs\`, \`tabGroups\`: Open, list, and organize agent tabs into collapsible tab groups.
- \`storage\`: Store tracked agent tab metadata, user preferences from ${brand.shortName}'s settings page, and the local pairing credential.
- \`alarms\`: Keep the relay connection alive, reconnect when needed, and clean up idle agent tabs.
- \`scripting\`: Inject the isolated handoff card only into tabs agents actively use, so the user can complete sensitive steps and click Continue.
- \`webNavigation\`: Detect popups and newly opened navigation targets from agent tabs so they stay grouped and tracked cleanly.
- \`webRequest\`: Observe-only request counting during the first seconds after navigation in agent tabs so agents wait until pages settle. Nothing is blocked, modified, or stored.
- \`notifications\`: Notify the user when an agent requests a handoff during a tab recording (where in-page cards are hidden) or when configured in settings.
- Host permission \`<all_urls>\`: Agents can work on any site the user directs them to and display the handoff card on that page.

**Remote code:** No. All extension JavaScript and CSS ships inside the signed package.

**Data usage:** Website content and user activity in agent-driven tabs only. Never sold, never used for advertising or credit decisions, and sent only to the relay paired by the user.

**Privacy policy URL:** ${brand.privacyPolicyUrl}
`
}

export function renderPrivacyPolicy(brand) {
  return `# ${brand.name} Privacy Policy

Publisher: ${brand.store.publisher} (${brand.homepageUrl})

${brand.name} is a Chromium extension that lets your paired AI agent relay interact with browser tabs at your explicit direction.

## What the extension handles
- **Page content, screenshots, network activity, and interactions** only in tabs opened by an agent or tabs you explicitly share using the toolbar button.
- **Tab recordings** when you ask an agent to record an active tab.
- **Local state and preferences** (tracked agent tab IDs, tab group preferences, idle cleanup timeout, and pairing credentials) kept in Chrome extension storage.
- **Local pairing token** obtained via ephemeral ECDH exchange with your paired relay and verified via HMAC on connection.

## Where data goes
- Strictly to **your paired relay** (default \`127.0.0.1:${brand.defaultPort}\`, or a remote relay host you explicitly configure and pair).
- ${brand.store.publisher} does not operate a relay proxy or telemetry server for this extension and does not receive, sell, or share your browsing data.

## Your choices
- Agents cannot touch your ordinary tabs unless you click the ${brand.shortName} toolbar button on them. Click again to take a tab back immediately.
- Removing the extension clears its browser storage.

## Contact
Support: ${brand.supportUrl} (${brand.store.contact})
`
}

export function walkFiles(dir) {
  const found = []
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile()) {
        const data = readFileSync(full)
        found.push({
          path: relative(dir, full).split(sep).join("/"),
          sha256: createHash("sha256").update(data).digest("hex"),
          bytes: data.length,
        })
      }
    }
  }
  walk(dir)
  found.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  return found
}
