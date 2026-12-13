# browser-extension

[![ci](https://github.com/we-the-rebel-alliance/browser-extension/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/we-the-rebel-alliance/browser-extension/actions/workflows/ci.yml)
[![licence: MIT](https://img.shields.io/badge/licence-MIT-yellow.svg)](LICENSE)

Brand-templated Chromium Manifest V3 extension wire-compatible with `browse` protocol v3 (`v0.4.x` relays).

## What it does

- **Drives tabs for agents over protocol v3:** supports ECDH pairing (8-character codes and `relay-pairing.json` auto-pairing), HMAC-authenticated sessions, tab groups, popup adoption, network-quiet detection (`net.quiet`), and idle tab cleanup.
- **Hands control back cleanly:** renders a closed-shadow-root, top-layer handoff card when an agent pauses for login, 2FA, passkey, CAPTCHA, or payment steps, or sends system notifications during tab recordings.
- **White-labels from a single JSON profile:** compiles `manifest.json`, icons, toolbar copy, onboarding/settings UI, CSS design tokens, default relay port, and store submission kits from `brands/<id>.json` with zero hardcoded product names in source code.

## Quick start

```sh
bun install
bun run typecheck
bun test
bun run build -- --brand brands/<id>.json
```

Each brand build writes to `dist/<id>/`:

| Output | Purpose |
|---|---|
| `dist/<id>/unpacked/` | Complete unpacked MV3 extension with deterministic `manifest.json` `key` |
| `dist/<id>/store.zip` | Store upload archive (`key` omitted as required by Chrome Web Store and Edge Add-ons) |
| `dist/<id>/extension.json` | File-level SHA-256 and byte-length pin for `unpacked/` (`ExtensionPin` format) |
| `dist/<id>/store/` | Generated `listing.md`, `permissions.json`, and `privacy-policy.md` |

## Brand guard and conformance

```sh
node scripts/brand-guard.mjs --self-test
node scripts/brand-guard.mjs
node scripts/brand-guard.mjs --dist dist/<id> --brand brands/<id>.json
bun scripts/conformance.mjs
```

- `scripts/brand-guard.mjs` enforces zero leaked vendor or alien brand strings across source files and verifies cross-brand isolation across built bundles.
- `scripts/conformance.mjs` verifies protocol v3 wire conformance against the pinned `browse` relay in `upstream.pin` and runs a live headless Chromium end-to-end leg when Chromium is installed.

## Store submission and enterprise fallback

### Chrome Web Store and Microsoft Edge Add-ons

1. Build the release package for your brand (`bun run build -- --brand brands/<id>.json` or download the tagged release assets).
2. Upload `dist/<id>/store.zip` (or `<brand>-browser-extension-<ver>.zip`). The build automatically strips `manifest.json` `key` and `update_url` and checks permissions against `store/permissions.json`.
3. Copy the generated store listing, permission justifications, and privacy policy from `dist/<id>/store/` (`listing.md`, `permissions.json`, `privacy-policy.md`, published in releases as `<primary>-listing.md`, `<primary>-permissions.json`, `<primary>-privacy-policy.md`).

### Enterprise policy and unpacked fallback

When store review is pending or managed browsers require pinned rollout:

- **Enterprise policy:** configure Chromium's `ExtensionInstallForcelist` / `ExtensionSettings` policy pointing to your self-hosted update manifest and CRX/unpacked release artifact.
- **Managed unpacked extension:** unpack `<brand>-browser-unpacked-<ver>.tar.gz` (or `dist/<id>/unpacked/`), verify every file against `extension.json` / `<brand>-extension.json` (`sha256` and `bytes`), launch Chromium with `--load-extension=<dir>`, and pass the derived extension origin (`chrome-extension://<extensionId>`) in the relay's extension-origins allowlist (configured via `relay.envPrefix` in `upstream.pin` + `EXTENSION_ORIGINS`) along with optional `relay-pairing.json` (`{ "code": "...", "port": <port> }`).

## Releases

Tagged releases (`v*` on `master`) are built without signing keys via `node scripts/release.mjs --all`, publishing both the primary brand and neutral white-label proof (`<brand>-browser-extension-<ver>.zip`, `<brand>-browser-unpacked-<ver>.tar.gz`, `<brand>-extension.json`, primary store submission kit files, top-level `extension.json`, schema-1 `release.json`, and bare-name `SHA256SUMS` verified with `sha256sum -c SHA256SUMS`).

## Licence and attribution

MIT. See [LICENSE](LICENSE), [NOTICE](NOTICE), and [upstream.pin](upstream.pin).
