# browser-extension

<!-- header:start -->
<!-- header:meta {"title":"Browser Extension","tagline_1":"Your browser, under your hand.","tagline_2":"Brand-templated MV3 for browse v3.","strip":"Chromium MV3 \u00b7 ECDH P-256 pairing \u00b7 handoff card \u00b7 per-brand builds","licence":"MIT","lang":"TypeScript","has_release":true} -->

<div align="center">

[![ci](https://github.com/we-the-rebel-alliance/browser-extension/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/we-the-rebel-alliance/browser-extension/actions/workflows/ci.yml)
[![docs](https://img.shields.io/badge/docs-mkdocs%20material-blue.svg)](https://we-the-rebel-alliance.github.io/browser-extension/)
[![release](https://img.shields.io/github/v/release/we-the-rebel-alliance/browser-extension?include_prereleases&label=release&logo=github)](https://github.com/we-the-rebel-alliance/browser-extension/releases)
[![licence](https://img.shields.io/badge/licence-MIT-yellow.svg)](LICENSE)
[![runtime](https://img.shields.io/badge/runtime-TypeScript-orange.svg)](#development)

</div>

```text
 ____
| __ ) _ __ _____      _____  ___ _ __
|  _ \| '__/ _ \ \ /\ / / __|/ _ \ '__|
| |_) | | | (_) \ V  V /\__ \  __/ |
|____/|_|  \___/ \_/\_/ |___/\___|_|

 _____      _                 _
| ____|_  _| |_ ___ _ __  ___(_) ___  _ __
|  _| \ \/ / __/ _ \ '_ \/ __| |/ _ \| '_ \
| |___ >  <| ||  __/ | | \__ \ | (_) | | | |
|_____/_/\_\\__\___|_| |_|___/_|\___/|_| |_|

   Your browser, under your hand.
   Brand-templated MV3 for browse v3.
```

<div align="center">

**Your browser, under your hand. Brand-templated MV3 for browse v3.**
Chromium MV3 · ECDH P-256 pairing · handoff card · per-brand builds

[Docs](https://we-the-rebel-alliance.github.io/browser-extension/) · [Quickstart](#30-second-start) · [Contract](docs/reference/contract.md) · [Development](#development) · [Security](https://github.com/we-the-rebel-alliance/browser-extension/security/policy)

</div>

<!-- header:end -->

A brand-templated Chromium Manifest V3 extension that is wire-compatible with `browse` protocol v3, so an agent drives
the tab you lend it and hands control back when a person is needed.

## What it does

- **Drives tabs for agents over protocol v3.** It supports ECDH pairing (8-character codes and `relay-pairing.json`
  auto-pairing), HMAC-authenticated sessions, tab groups, popup adoption, network-quiet detection (`net.quiet`) and
  idle tab cleanup.
- **Isolates CDP and tab access.** A fail-closed CDP deny-list blocks cookie, storage, `Fetch.*`, `Browser.*` and
  cross-target `Target.*` commands, auto-detaches cross-origin child frames, redacts cookie and authorisation headers
  from network events, and restricts debugger attachment to explicitly granted tabs with a visible `ON` badge.
- **Hands control back cleanly.** A closed-shadow-root, top-layer handoff card appears when an agent pauses for login,
  2FA, passkey, CAPTCHA or payment, and a system notification covers a tab recording.
- **White-labels from a single JSON profile.** It compiles `manifest.json`, icons, toolbar copy, onboarding and
  settings UI, CSS design tokens, the default relay port and the store submission kit from `brands/<id>.json`, with
  zero hardcoded product names in source code.

## Contract

- **For:** every browser brand that ships a Chromium MV3 extension speaking `browse` protocol v3, and every person
  who lends a tab to an agent, so the wire protocol, the handoff and the brand pipeline are written once.
- **Not for:** the agent, the relay or the release channel. The `browse` relay is upstream and pinned in
  [`upstream.pin`](upstream.pin), agents live in their own repositories, and
  [`.github`](https://github.com/we-the-rebel-alliance/.github) holds the reusable workflows this repository calls.
- **Publishes:** unsigned release artifacts on a `v*` tag (per-brand `store.zip`, unpacked tarball, `extension.json`
  file pin, store submission kit, `release.json` and `SHA256SUMS`), and a Chromium MV3 bundle for each brand profile in
  `brands/`.
- **Consumes:** the pinned `browse` relay in [`upstream.pin`](upstream.pin) for protocol conformance, `solid-js` and
  `@kobalte/core` for the UI, and the organisation's reusable workflows for its checks, its docs site and its release.
  It takes no vendor or alien brand package.
- **Run by:** the browser that loads the unpacked bundle or the store package, and the relay it pairs with. The
  `brand` and `check` jobs run it in CI, and a person runs the quick start below at a terminal.

## Highlights

- **One profile, every surface.** A brand JSON sets the manifest, the icons, the copy, the palette, the port and the
  store kit, so a new brand is a file and not a fork.
- **Strict brand guard.** `scripts/brand-guard.mjs` fails on a vendor or alien brand string in source, and proves
  cross-brand isolation on built bundles.
- **Deterministic packages.** Every build writes an `extension.json` file pin, and `store.zip` omits the `key` that the
  unpacked bundle keeps, as the Chrome Web Store and Edge Add-ons require.
- **A clean handoff.** The handoff card sits in the top layer behind a closed shadow root, so a site cannot read or
  restyle it.
- **Fail-closed CDP boundary.** Cookie extraction, cross-origin child targets and ungranted tabs are refused before
  `chrome.debugger` runs, and credential headers are redacted on outbound network events.

## 30-second start

```sh
bun install
bun run typecheck
bun test
bun run build -- --brand brands/normal.json
```

Each brand build writes to `dist/<id>/`:

| Output | Purpose |
|---|---|
| `dist/<id>/unpacked/` | Complete unpacked MV3 extension with deterministic `manifest.json` `key` |
| `dist/<id>/store.zip` | Store upload archive (`key` omitted as required by Chrome Web Store and Edge Add-ons) |
| `dist/<id>/extension.json` | File-level SHA-256 and byte-length pin for `unpacked/` (`ExtensionPin` format) |
| `dist/<id>/store/` | Generated `listing.md`, `permissions.json` and `privacy-policy.md` |

## Documentation

- [The contract](docs/reference/contract.md) says what this repository is for and where its concerns end.
- [The docs site](https://we-the-rebel-alliance.github.io/browser-extension/) carries the same pages, built with
  MkDocs Material and self-hosted OpenMono and Inter.
- [CONTRIBUTING.md](CONTRIBUTING.md) says how to change the repository and what a pull request passes first.
- [SECURITY.md](SECURITY.md) says how to report a vulnerability privately, and never in a public issue.
- [NOTICE](NOTICE) and [upstream.pin](upstream.pin) carry the upstream attribution and the pinned relay.

## Development

```sh
bun install --frozen-lockfile
bun run typecheck
bun test
node scripts/brand-guard.mjs --self-test
node scripts/brand-guard.mjs
bun run build -- --brand brands/normal.json
bun scripts/conformance.mjs
actionlint -color
```

CI runs the same checks: `brand` runs the brand guard, `check` runs the typecheck, the tests, two brand builds, the
brand guard on each output and the conformance suite, `actionlint` lints every workflow, `docs` builds the site with
`mkdocs build --strict`, and `repo-check` runs the organisation standards checker. `ci` is the required check.

## Release

A `v*` tag on `master` builds every brand without signing keys through `node scripts/release.mjs --all`. The release
publishes the primary brand and the neutral white-label proof: `<brand>-browser-extension-<ver>.zip`,
`<brand>-browser-unpacked-<ver>.tar.gz`, `<brand>-extension.json`, the primary store submission kit files, a top-level
`extension.json`, a schema-1 `release.json` and a bare-name `SHA256SUMS` that `sha256sum -c SHA256SUMS` verifies.

## Licence

MIT. See [LICENSE](LICENSE), [NOTICE](NOTICE) and [upstream.pin](upstream.pin).
