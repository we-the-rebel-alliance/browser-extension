import { defineConfig } from "vite"
import { fileURLToPath } from "node:url"
import { loadBrand } from "./scripts/brand-util.mjs"

const brandFile = process.env.BROWSER_BRAND_FILE
const activeBrand = brandFile ? loadBrand(brandFile) : undefined
const outDir = process.env.BROWSER_OUT_DIR ?? "dist"

// Content scripts are classic scripts and cannot import modules, so the page-status script builds on its
// own as a single IIFE next to the main build's output.
export default defineConfig(({ mode }) => ({
  define: {
    ...(activeBrand ? { __BRAND_CONFIG__: JSON.stringify(activeBrand) } : {}),
  },
  root: fileURLToPath(new URL(".", import.meta.url)),
  publicDir: false,
  build: {
    outDir,
    emptyOutDir: false,
    target: "chrome130",
    minify: mode !== "development",
    sourcemap: mode === "development" ? "inline" : false,
    lib: {
      entry: fileURLToPath(new URL("./src/content/page-status.ts", import.meta.url)),
      formats: ["iife"],
      name: "browserExtensionPageStatus",
      fileName: () => "content.js",
    },
  },
}))
