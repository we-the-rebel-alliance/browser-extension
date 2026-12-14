# The contract

What `we-the-rebel-alliance/browser-extension` is for, and where its concerns end, so two repositories never hold the
same thing. The same five lines are the `## Contract` section of the [README](https://github.com/we-the-rebel-alliance/browser-extension#contract).

- **For:** every browser brand that ships a Chromium MV3 extension speaking `browse` protocol v3, and every person
  who lends a tab to an agent, so the wire protocol, the handoff and the brand pipeline are written once.
- **Not for:** the agent, the relay or the release channel. The `browse` relay is upstream and pinned in
  [`upstream.pin`](https://github.com/we-the-rebel-alliance/browser-extension/blob/master/upstream.pin), agents live in
  their own repositories, and [`.github`](https://github.com/we-the-rebel-alliance/.github) holds the reusable workflows
  this repository calls.
- **Publishes:** unsigned release artifacts on a `v*` tag (per-brand `store.zip`, unpacked tarball, `extension.json`
  file pin, store submission kit, `release.json` and `SHA256SUMS`), and a Chromium MV3 bundle for each brand profile in
  `brands/`.
- **Consumes:** the pinned `browse` relay in
  [`upstream.pin`](https://github.com/we-the-rebel-alliance/browser-extension/blob/master/upstream.pin) for protocol
  conformance, `solid-js` and `@kobalte/core` for the UI, and the organisation's reusable workflows for its checks, its
  docs site and its release. It takes no vendor or alien brand package.
- **Run by:** the browser that loads the unpacked bundle or the store package, and the relay it pairs with. The
  `brand` and `check` jobs run it in CI, and a person runs the quick start at a terminal.

## What this repository never holds

- **No vendor package.** `package.json` and `bun.lock` carry no upstream UI package, and `scripts/brand-guard.mjs`
  proves it.
- **No client brand in source.** Every product name, domain, port, key, icon and palette lives in `brands/<id>.json`
  or `brands/<id>/icons/`, and source, `public/` and `scripts/` stay neutral.
- **No broken wire compatibility.** `src/agent-relay/protocol.ts` and the ECDH pairing files keep protocol v3, so a
  `v0.4.x` relay still pairs.

## Security boundary

- **Explicit tab grants.** Agents may attach to or drive only tabs granted by a user toolbar click (`grantUser`), fresh
  tabs created by the extension (`tabs.create`), or popups opened by an already-granted tab (`popups.ts`). Ungranted tabs
  and restricted browser or extension URLs fail closed with `TAB_NOT_GRANTED` or `TAB_RESTRICTED`, and attached tabs
  display a visible `ON` toolbar badge until detached or taken back.
- **Fail-closed CDP deny-list.** `Network.getAllCookies`, `Network.getCookies`, `Storage.getCookies`, `Page.getCookies`,
  cookie/storage mutation methods, `Fetch.*`, `Browser.*` and non-allowlisted `Target.*` methods fail closed with
  `CDP_METHOD_DENIED` regardless of casing or whitespace padding.
- **Cross-origin child target isolation.** Cross-origin and restricted child targets are auto-detached and dropped, and
  commands targeting disallowed or unknown child sessions fail with `CDP_CROSS_ORIGIN_TARGET_DENIED`.
- **Network event redaction.** `Cookie`, `Set-Cookie`, `Authorization`, `Proxy-Authorization` headers and cookie arrays
  on `Network.*` events are redacted before leaving the extension.

## The brand pipeline

A brand is one JSON profile. The build compiles the manifest, the icons, the toolbar copy, the onboarding and settings
UI, the CSS design tokens, the default relay port and the store submission kit from it. A second brand proves the
pipeline, and the guard checks that neither bundle carries the other's strings:

```sh
bun run build -- --brand brands/normal.json
bun run build -- --brand brands/acme.json
node scripts/brand-guard.mjs --dist dist/normal --brand brands/normal.json
node scripts/brand-guard.mjs --dist dist/acme --brand brands/acme.json
```
