# AGENTS.md

Brand-templated Chromium Manifest V3 extension wire-compatible with `browse` protocol v3 (`v0.4.x` relays).

## Rules

- Keep `src/`, `public/`, HTML entrypoints, and `scripts/` strictly brand-neutral (`node scripts/brand-guard.mjs`). Brand-specific copy, domains, ports, keys, icons, and colour palettes belong exclusively in `brands/<id>.json` and `brands/<id>/icons/`.
- Never add upstream vendor or UI packages to `package.json` or `bun.lock`.
- Preserve `browse` protocol v3 wire compatibility (`src/agent-relay/protocol.ts`, `src/background/agent-relay/*`, ECDH pairing, `relay-pairing.json`, and capabilities `tab-release`, `tab-windows`, `keep-open`, `tab-pages`, `net-quiet`).
- Keep `LICENSE`, `NOTICE`, and `upstream.pin` accurate when updating upstream pins.
- Store builds (`store.zip`) must omit `manifest.json` `key` and `update_url`; unpacked builds (`unpacked/`) must keep the brand's deterministic `key` and match `extension.json` file digests.

## Checks

Run these checks before opening a pull request:

```sh
node scripts/brand-guard.mjs --self-test
node scripts/brand-guard.mjs
bun run typecheck
bun test
bun run build
bun scripts/conformance.mjs
actionlint -color
```
