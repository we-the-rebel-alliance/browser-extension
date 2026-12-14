# Browser Extension

A brand-templated Chromium Manifest V3 extension that is wire-compatible with `browse` protocol v3. An agent drives the
tab you lend it, and control comes back to you when a person is needed.

## What it is for

- **Tabs for an agent, over protocol v3.** ECDH pairing, HMAC-authenticated sessions, tab groups, popup adoption,
  network-quiet detection and idle tab cleanup.
- **Fail-closed CDP and tab grants.** Explicit per-tab grants (`user` toolbar lend or extension-created `agent` tabs)
  with an `ON` toolbar badge, a hard CDP deny-list, cross-origin child target isolation and network cookie redaction.
- **A clean handoff.** A closed-shadow-root, top-layer card appears when an agent pauses for login, 2FA, passkey,
  CAPTCHA or payment.
- **One brand profile, every surface.** The manifest, icons, copy, palette, default port and store kit come from
  `brands/<id>.json`, with zero hardcoded product names in source code.

The contract, which says what this repository is for and where its concerns end, is [the contract](reference/contract.md).

## Where to start

| If you want to | Read |
|---|---|
| Know what this repository is for, and where its concerns end | [The contract](reference/contract.md) |
| Build a brand bundle, or add a brand | [The quick start](https://github.com/we-the-rebel-alliance/browser-extension#30-second-start) |
| Change the repository and open a pull request | [CONTRIBUTING.md](https://github.com/we-the-rebel-alliance/browser-extension/blob/master/CONTRIBUTING.md) |
| Report a vulnerability | [The security policy](https://github.com/we-the-rebel-alliance/browser-extension/blob/master/SECURITY.md) |

## Build a brand

```sh
bun install
bun run typecheck
bun test
bun run build -- --brand brands/normal.json
```

A build writes `dist/<id>/unpacked/`, `dist/<id>/store.zip`, `dist/<id>/extension.json` and `dist/<id>/store/`. The
unpacked bundle keeps the brand's deterministic `manifest.json` `key`; the store archive omits it, as the Chrome Web
Store and Edge Add-ons require.

## The checks

| Check | What it proves |
|---|---|
| `node scripts/brand-guard.mjs --self-test` | The guard rejects a vendor or alien brand string and accepts a clean tree |
| `node scripts/brand-guard.mjs` | No source file, asset or script names a vendor or a foreign brand |
| `bun run typecheck` | The TypeScript compiles |
| `bun test` | The unit and isolated tests pass |
| `bun scripts/conformance.mjs` | The wire protocol matches the pinned `browse` relay in [`upstream.pin`](https://github.com/we-the-rebel-alliance/browser-extension/blob/master/upstream.pin) |
| `actionlint -color` | Every workflow lints |

CI runs the same checks on our own runners, and `ci` is the required check.
