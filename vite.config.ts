import { defineConfig, type Plugin } from "vite"
import solid from "vite-plugin-solid"
import { fileURLToPath } from "node:url"
import { buildThemeCss, loadBrand } from "./scripts/brand-util.mjs"

const brandFile = process.env.BROWSER_BRAND_FILE
const activeBrand = brandFile ? loadBrand(brandFile) : undefined

function brandHtmlPlugin(): Plugin {
  return {
    name: "brand-html",
    transformIndexHtml(html, ctx) {
      if (!activeBrand) return html
      let title = activeBrand.copy.welcomeTitle
      if (ctx.filename.endsWith("onboarding.html")) title = activeBrand.copy.onboardingTitle
      else if (ctx.filename.endsWith("settings.html")) title = activeBrand.copy.settingsTitle
      const themed = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
      if (ctx.filename.endsWith("welcome.html")) return themed
      return themed.replace("</head>", `  <style id="brand-theme">${buildThemeCss(activeBrand)}</style>\n  </head>`)
    },
  }
}

const outDir = process.env.BROWSER_OUT_DIR ?? "dist"
const buildStamp = process.env.BROWSER_EXT_BUILD ?? new Date().toISOString()

// The extension service worker must keep a stable name for manifest.json; everything else is content-hashed.
export default defineConfig(({ mode }) => ({
  define: {
    __BROWSER_EXT_BUILD__: JSON.stringify(buildStamp),
    __BROWSER_EXT_TEST_HOOKS__: JSON.stringify(process.env.BROWSER_EXT_TEST_HOOKS === "1"),
    ...(activeBrand ? { __BRAND_CONFIG__: JSON.stringify(activeBrand) } : {}),
  },
  plugins: [solid(), brandHtmlPlugin()],
  root: fileURLToPath(new URL(".", import.meta.url)),
  publicDir: "public",
  base: "./",
  build: {
    outDir,
    emptyOutDir: true,
    target: "chrome130",
    minify: mode !== "development",
    sourcemap: mode === "development" ? "inline" : false,
    modulePreload: false,
    rolldownOptions: {
      input: {
        welcome: fileURLToPath(new URL("./welcome.html", import.meta.url)),
        onboarding: fileURLToPath(new URL("./onboarding.html", import.meta.url)),
        settings: fileURLToPath(new URL("./settings.html", import.meta.url)),
        background: fileURLToPath(new URL("./src/background/index.ts", import.meta.url)),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js"),
      },
    },
  },
}))
