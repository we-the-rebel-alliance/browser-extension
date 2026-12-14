# Contributing

`browser-extension` is a public repository of `we-the-rebel-alliance`. A change reaches users through a pull request
that passes `ci`, so this page says how to make one.

## Before you start

- **Read the contract.** [docs/reference/contract.md](docs/reference/contract.md) says what the repository is for and
  where its concerns end. A change outside it belongs in another repository.
- **A task is one pull request.** Branch from `master`, keep one concern per pull request, and close the task with
  `Closes #<task>` in the description.
- **Never push to `master`.** Every change lands through a pull request that passes `ci`, and no tag is cut without
  the master's word.

## Set up

```sh
git clone https://github.com/we-the-rebel-alliance/browser-extension.git
cd browser-extension
bun install --frozen-lockfile
```

Bun 1.4.4 or later builds the repository. Node 24 runs the scripts, and Python 3 with the pinned
[docs/requirements.txt](docs/requirements.txt) builds the site.

## Run the checks

Run what `ci` runs before you open a pull request:

```sh
node scripts/brand-guard.mjs --self-test
node scripts/brand-guard.mjs
bun run typecheck
bun test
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

## What a change keeps

- **Source stays brand-neutral.** `src/`, `public/`, the HTML entrypoints and `scripts/` carry no product or vendor
  name. Brand copy, domains, ports, keys, icons and palettes live in `brands/<id>.json` and `brands/<id>/icons/`.
  `node scripts/brand-guard.mjs` fails otherwise.
- **The wire stays v3.** Preserve `src/agent-relay/protocol.ts`, the ECDH pairing files, `relay-pairing.json` and the
  `tab-release`, `tab-windows`, `keep-open`, `tab-pages` and `net-quiet` capabilities.
- **The pins stay accurate.** Keep [NOTICE](NOTICE), [LICENSE](LICENSE) and [upstream.pin](upstream.pin) true when you
  move an upstream pin.
- **The packages stay correct.** `store.zip` omits the `manifest.json` `key` and `update_url`; `unpacked/` keeps the
  brand's deterministic `key` and matches `extension.json`.
- **The prose follows house style.** British English, short sentences, zero contractions and zero em or en dashes.
  Every action is pinned by a 40-character commit SHA, and every job names one of our runners.

## The docs site

The site is MkDocs Material with `theme.font: false`, and it serves OpenMono and Inter from `docs/fonts/`, so no page
asks a font host. A page the nav does not name, or a link that resolves nowhere, fails `mkdocs build --strict`. Add a
page and its nav entry in the same pull request, and never edit the pinned font files: their bytes are the proof.

## Report a vulnerability

Never open a public issue for a vulnerability. [SECURITY.md](SECURITY.md) says how to report one privately.

## Licence

A contribution is MIT, under [LICENSE](LICENSE). The repository keeps its upstream attribution in [NOTICE](NOTICE).
