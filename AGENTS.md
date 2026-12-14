# AGENTS.md

Brand-templated Chromium Manifest V3 extension wire-compatible with `browse` protocol v3 (`v0.4.x` relays). An agent
drives the tab a person lends it, and control comes back through a top-layer handoff card.

The contract is [docs/reference/contract.md](docs/reference/contract.md), the contribution rules are
[CONTRIBUTING.md](CONTRIBUTING.md), and where this file is silent,
[principles](https://github.com/we-the-rebel-alliance/principles) decides.

## The map

| Path | What it holds |
|---|---|
| `src/` | Background, content and agent-relay source: the ECDH pairing, the HMAC sessions, the tab lifecycle and the handoff card |
| `src/agent-relay/protocol.ts` | The protocol v3 wire types; keep them compatible with a `v0.4.x` relay |
| `public/` | The neutral manifest and icon defaults |
| `brands/<id>.json` | One brand profile: name, domain, port, key, copy, palette and store kit |
| `brands/<id>/icons/` | The brand's icons |
| `scripts/build.mjs` | Compiles a brand profile into `dist/<id>/` |
| `scripts/brand-guard.mjs` | The brand guard and its `--self-test` |
| `scripts/conformance.mjs` | The protocol v3 conformance suite, against the relay in `upstream.pin` |
| `scripts/release.mjs` | The tagged release: every brand, `release.json` and `SHA256SUMS` |
| `test/` | The unit and isolated tests, run by `bun test` |
| `store/` | The store permission contract a build checks against |
| `docs/` | The MkDocs site, built with MkDocs Material and self-hosted OpenMono and Inter |
| `mkdocs.yml` | The site's name, nav and strict build |
| `upstream.pin` | The pinned upstream tag, commit, tree digest, relay and Chromium |

## Commands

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

The docs site has its own check:

```sh
python3 -m venv .venv
.venv/bin/pip install -r docs/requirements.txt
.venv/bin/mkdocs build --strict
```

## The rules

- **Source stays brand-neutral.** `src/`, `public/`, the HTML entrypoints and `scripts/` carry no product or vendor
  name; `node scripts/brand-guard.mjs` fails otherwise. Brand copy, domains, ports, keys, icons and palettes live in
  `brands/<id>.json` and `brands/<id>/icons/`. The only skip is the byte-pinned `docs/fonts/` bundle, whose licence
  texts name their own authors.
- **Never add a vendor or UI package.** `package.json` and `bun.lock` carry no upstream UI package; CI greps for it.
- **Keep the wire at v3.** Preserve `src/agent-relay/protocol.ts`, the ECDH pairing, `relay-pairing.json` and the
  `tab-release`, `tab-windows`, `keep-open`, `tab-pages` and `net-quiet` capabilities.
- **Keep the pins true.** Update `LICENSE`, `NOTICE` and `upstream.pin` together when you move an upstream pin.
- **Keep the packages correct.** `store.zip` omits the `manifest.json` `key` and `update_url`; `unpacked/` keeps the
  brand's deterministic `key` and matches `extension.json`.
- **Never edit the pinned fonts.** `docs/fonts/openmono/` and `docs/fonts/inter/` are byte-identical to Decision 0040,
  and their SHA-256 pins are the proof.
- **One task, one pull request.** Branch from `master`, keep one concern, and close the task with `Closes #<task>`.
  Never push to `master` and never cut a tag without approval.

## Before a pull request

Run the commands above. They are what `ci` runs: `brand` runs the guard, `check` runs the typecheck, the tests, two
brand builds, the guard on each output and the conformance suite, `actionlint` lints the workflows, `docs` builds the
site, and `repo-check` runs the organisation standards checker. `ci` is the required check.

<!-- org-baseline:start -->
## Organisation baseline

- **House style:** British English, short sentences, zero contractions and zero em or en dashes in prose.
- **Brand neutrality:** standalone platforms, services, plugins and contracts never name a client brand.
- **Pull requests:** branch from `master`, keep one concern per pull request and pass `ci` before merge.
- **No direct pushes or unapproved tags:** never push directly to `master` and never tag a release without approval.
- **Secrets:** never commit, log or print credentials, tokens or private keys.
- **Standards:** [repository-style.md](https://github.com/we-the-rebel-alliance/principles/blob/master/how-we-work/repository-style.md).
<!-- org-baseline:end -->
