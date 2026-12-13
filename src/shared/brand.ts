// Active brand profile and runtime theme helpers.
// At build time (`vite build`), `__BRAND_CONFIG__` is injected from `--brand brands/<id>.json` so only the
// selected brand's strings, icons, port, key, and palette are compiled into the extension bundle.

export type BrandPalette = {
  readonly bgBase: string
  readonly bgDeep: string
  readonly bgLayer01: string
  readonly bgLayer02: string
  readonly bgInverse: string
  readonly bgButtonNeutral: string
  readonly bgButtonContrast: string
  readonly textBase: string
  readonly textMuted: string
  readonly textFaint: string
  readonly textInverse: string
  readonly textContrast: string
  readonly textAccent: string
  readonly textAccentHover: string
  readonly borderBase: string
  readonly borderMuted: string
  readonly borderStrong: string
  readonly borderFocus: string
  readonly borderInverse: string
  readonly iconMuted: string
  readonly stateSuccessFg: string
  readonly stateWarningFg: string
  readonly stateWarningBg: string
  readonly stateWarningBorder: string
  readonly stateDangerFg: string
  readonly overlayHover: string
  readonly overlayContrastHover: string
  readonly overlayContrastPressed: string
  readonly badgeDefault: string
  readonly badgeRun: string
  readonly badgeWait: string
  readonly handoffAccent: string
  readonly handoffBg: string
  readonly handoffFg: string
  readonly handoffMuted: string
  readonly handoffFaint: string
  readonly handoffRing: string
  readonly handoffButton: string
  readonly handoffButtonFg: string
  readonly handoffButtonHover: string
  readonly handoffVignetteRgb: string
}

export type BrandProfile = {
  readonly id: string
  readonly name: string
  readonly shortName: string
  readonly description: string
  readonly actionTitle: string
  readonly attachedTitle: string
  readonly domain: string
  readonly homepageUrl: string
  readonly supportUrl: string
  readonly privacyPolicyUrl: string
  readonly defaultPort: number
  readonly unpackedKey: string
  readonly unpackedExtensionId?: string
  readonly cli: {
    readonly name: string
    readonly npmPackage: string
    readonly installCommand: string
    readonly installPowerShellCommand: string
    readonly npmInstallCommand: string
    readonly updateNpmCommand: string
    readonly updateNpxCommand: string
    readonly agentHint: string
  }
  readonly copy: {
    readonly handoffTitle: string
    readonly handoffWaitingLabel: string
    readonly handoffDefaultMessage: string
    readonly handoffSourceLabel: string
    readonly tabGroupSharedName: string
    readonly tabGroupSessionFallback: string
    readonly onboardingTitle: string
    readonly settingsTitle: string
    readonly welcomeTitle: string
    readonly agentTryPrompt: string
    readonly remoteHostHint: string
  }
  readonly store: {
    readonly category: string
    readonly summary: string
    readonly publisher: string
    readonly contact: string
  }
  readonly icons: {
    readonly dir: string
    readonly svg: string
    readonly "16": string
    readonly "32": string
    readonly "48": string
    readonly "128": string
    readonly inlineMarkSvg: string
  }
  readonly theme: {
    readonly dark: BrandPalette
    readonly light: BrandPalette
  }
}

declare const __BRAND_CONFIG__: BrandProfile | undefined

const DEFAULT_PALETTE_DARK: BrandPalette = {
  bgBase: "#111215",
  bgDeep: "#0b0c0e",
  bgLayer01: "#181a1f",
  bgLayer02: "#20232a",
  bgInverse: "#f3f4f6",
  bgButtonNeutral: "#22252c",
  bgButtonContrast: "#f3f4f6",
  textBase: "#f3f4f6",
  textMuted: "#9ca3af",
  textFaint: "#6b7280",
  textInverse: "#111215",
  textContrast: "#111215",
  textAccent: "#60a5fa",
  textAccentHover: "#93c5fd",
  borderBase: "rgba(255, 255, 255, 0.12)",
  borderMuted: "rgba(255, 255, 255, 0.08)",
  borderStrong: "rgba(255, 255, 255, 0.2)",
  borderFocus: "#60a5fa",
  borderInverse: "#f3f4f6",
  iconMuted: "#9ca3af",
  stateSuccessFg: "#34d399",
  stateWarningFg: "#fbbf24",
  stateWarningBg: "rgba(251, 191, 36, 0.12)",
  stateWarningBorder: "rgba(251, 191, 36, 0.35)",
  stateDangerFg: "#f87171",
  overlayHover: "rgba(255, 255, 255, 0.08)",
  overlayContrastHover: "rgba(255, 255, 255, 0.12)",
  overlayContrastPressed: "rgba(255, 255, 255, 0.2)",
  badgeDefault: "#3b3b3b",
  badgeRun: "#b45309",
  badgeWait: "#2563eb",
  handoffAccent: "#4c8dff",
  handoffBg: "#161616",
  handoffFg: "#ededed",
  handoffMuted: "#a0a0a0",
  handoffFaint: "#707070",
  handoffRing: "rgba(255,255,255,.09)",
  handoffButton: "#ededed",
  handoffButtonFg: "#111111",
  handoffButtonHover: "#ffffff",
  handoffVignetteRgb: "76, 141, 255",
}

const DEFAULT_PALETTE_LIGHT: BrandPalette = {
  bgBase: "#f9fafb",
  bgDeep: "#f1f3f5",
  bgLayer01: "#ffffff",
  bgLayer02: "#f3f4f6",
  bgInverse: "#111827",
  bgButtonNeutral: "#ffffff",
  bgButtonContrast: "#111827",
  textBase: "#111827",
  textMuted: "#4b5563",
  textFaint: "#6b7280",
  textInverse: "#ffffff",
  textContrast: "#ffffff",
  textAccent: "#2563eb",
  textAccentHover: "#1d4ed8",
  borderBase: "rgba(17, 24, 39, 0.12)",
  borderMuted: "rgba(17, 24, 39, 0.08)",
  borderStrong: "rgba(17, 24, 39, 0.2)",
  borderFocus: "#2563eb",
  borderInverse: "#111827",
  iconMuted: "#6b7280",
  stateSuccessFg: "#15803d",
  stateWarningFg: "#b45309",
  stateWarningBg: "rgba(180, 83, 9, 0.08)",
  stateWarningBorder: "rgba(180, 83, 9, 0.3)",
  stateDangerFg: "#dc2626",
  overlayHover: "rgba(17, 24, 39, 0.06)",
  overlayContrastHover: "rgba(255, 255, 255, 0.12)",
  overlayContrastPressed: "rgba(255, 255, 255, 0.2)",
  badgeDefault: "#3b3b3b",
  badgeRun: "#b45309",
  badgeWait: "#2563eb",
  handoffAccent: "#2563eb",
  handoffBg: "#ffffff",
  handoffFg: "#171717",
  handoffMuted: "#5f5f5f",
  handoffFaint: "#8f8f8f",
  handoffRing: "rgba(0,0,0,.09)",
  handoffButton: "#171717",
  handoffButtonFg: "#ffffff",
  handoffButtonHover: "#000000",
  handoffVignetteRgb: "37, 99, 235",
}

const NEUTRAL_DEFAULT_BRAND: BrandProfile = {
  id: "browser-relay",
  name: "Browser Relay Extension",
  shortName: "Browser",
  description: "Lets your AI agent use your real browser: open and drive tabs, take screenshots, and hand logins back to you.",
  actionTitle: "Browser Relay Extension · Click to let agents use this tab",
  attachedTitle: "Browser · Agents can use this tab. Click to stop.",
  domain: "localhost.invalid",
  homepageUrl: "https://localhost.invalid",
  supportUrl: "https://localhost.invalid/support",
  privacyPolicyUrl: "https://localhost.invalid/privacy",
  defaultPort: 19988,
  unpackedKey: "",
  unpackedExtensionId: "pkmhmbaglonccfcpimcbfgilghjhcepe",
  cli: {
    name: "browser-relay",
    npmPackage: "browser-relay",
    installCommand: "curl -fsSL https://localhost.invalid/install | bash",
    installPowerShellCommand: "irm https://localhost.invalid/install.ps1 | iex",
    npmInstallCommand: "npx browser-relay install",
    updateNpmCommand: "npm install -g browser-relay@latest",
    updateNpxCommand: "npx browser-relay@latest install",
    agentHint: "Any agent that supports MCP and can run commands.",
  },
  copy: {
    handoffTitle: "Your turn",
    handoffWaitingLabel: "Waiting for you",
    handoffDefaultMessage: "Finish this step, then continue.",
    handoffSourceLabel: "Browser",
    tabGroupSharedName: "Agents",
    tabGroupSessionFallback: "Agent",
    onboardingTitle: "Connect your agent · Browser",
    settingsTitle: "Settings · Browser",
    welcomeTitle: "Browser",
    agentTryPrompt: "Open news.ycombinator.com and tell me the top story",
    remoteHostHint: "devbox.tailnet.ts.net",
  },
  store: {
    category: "Developer Tools",
    summary: "Let your AI agent use your real browser: open and drive tabs, take screenshots, and hand logins back to you.",
    publisher: "Browser Relay",
    contact: "support@localhost.invalid",
  },
  icons: {
    dir: "public/icons",
    svg: "logo.svg",
    "16": "icon-16.png",
    "32": "icon-32.png",
    "48": "icon-48.png",
    "128": "icon-128.png",
    inlineMarkSvg:
      '<svg class="mark" viewBox="0 0 16 20" width="9" height="11" aria-hidden="true"><path d="M12 16H4V8h8v8Z" fill="currentColor" opacity=".45"/><path d="M12 4H4v12h8V4Zm4 16H0V0h16v20Z" fill="currentColor"/></svg>',
  },
  theme: {
    dark: DEFAULT_PALETTE_DARK,
    light: DEFAULT_PALETTE_LIGHT,
  },
}

export const brand: BrandProfile =
  typeof __BRAND_CONFIG__ !== "undefined"
    ? __BRAND_CONFIG__
    : ((globalThis as { __BROWSER_BRAND__?: BrandProfile }).__BROWSER_BRAND__ ?? NEUTRAL_DEFAULT_BRAND)

export function paletteVars(palette: BrandPalette): Record<string, string> {
  return {
    "--ui-bg-base": palette.bgBase,
    "--ui-bg-deep": palette.bgDeep,
    "--ui-bg-layer-01": palette.bgLayer01,
    "--ui-bg-layer-02": palette.bgLayer02,
    "--ui-bg-inverse": palette.bgInverse,
    "--ui-bg-button-neutral": palette.bgButtonNeutral,
    "--ui-bg-button-contrast": palette.bgButtonContrast,
    "--ui-text-base": palette.textBase,
    "--ui-text-muted": palette.textMuted,
    "--ui-text-faint": palette.textFaint,
    "--ui-text-inverse": palette.textInverse,
    "--ui-text-contrast": palette.textContrast,
    "--ui-text-accent": palette.textAccent,
    "--ui-text-accent-hover": palette.textAccentHover,
    "--ui-border-base": palette.borderBase,
    "--ui-border-muted": palette.borderMuted,
    "--ui-border-strong": palette.borderStrong,
    "--ui-border-focus": palette.borderFocus,
    "--ui-border-inverse": palette.borderInverse,
    "--ui-icon-muted": palette.iconMuted,
    "--ui-state-success-fg": palette.stateSuccessFg,
    "--ui-state-warning-fg": palette.stateWarningFg,
    "--ui-state-warning-bg": palette.stateWarningBg,
    "--ui-state-warning-border": palette.stateWarningBorder,
    "--ui-state-danger-fg": palette.stateDangerFg,
    "--ui-overlay-hover": palette.overlayHover,
    "--ui-overlay-contrast-hover": palette.overlayContrastHover,
    "--ui-overlay-contrast-pressed": palette.overlayContrastPressed,
  }
}

export function brandThemeCss(profile: BrandProfile = brand): string {
  const format = (selector: string, vars: Record<string, string>) =>
    `${selector}{${Object.entries(vars)
      .map(([k, v]) => `${k}:${v}`)
      .join(";")}}`
  return `${format(':root[data-color-scheme="dark"]', paletteVars(profile.theme.dark))}\n${format(':root[data-color-scheme="light"]', paletteVars(profile.theme.light))}`
}
