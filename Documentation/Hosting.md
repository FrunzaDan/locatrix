# Hosting Locatrix

The web app is static files, so any static host works (roadmap O8: Cloudflare Workers is prepared; nothing is deployed).
This page lists what the host must do, how to check it, and sample configurations.

## What to publish

`src/UI/dist/locatrix-web/browser/` (from `npm run build`): the root `index.html`, one folder per language (`en/`,
`ro/`, ADR-0026) and `data/`. The basemap archive goes beside it as `basemap/basemap.pmtiles` (ADR-0019; the app reads
`../basemap/` from the language folder; it falls back to OpenFreeMap when it is missing).

## Rules

| Rule | Why |
|---|---|
| `/` serves the root `index.html`; `/en/` and `/ro/` serve their own `index.html` | The root page adds the language to old links |
| An address without a file extension under `/en/` or `/ro/` serves that language's `index.html` (deep links such as `/en/explore?…`, `/ro/places/<id>`); elsewhere without an extension the root page | SPA routing |
| A missing file with an extension (data, JS, tiles) is a 404, not the index page | A missing artifact must fail loudly |
| Range requests answer 206 with `Content-Range` | PMTiles archives are read by byte range (ADR-0016) |
| `.pmtiles` is never compressed by the host | Range on compressed bytes breaks |
| `catalog.json`, JS and CSS are compressed (br or gzip) | Size: `catalog.json` is about 0.8 MB |
| Hashed JS/CSS: `Cache-Control: public, max-age=31536000, immutable` | The file name changes with the content |
| `index.html` files: `Cache-Control: no-cache` | They name the hashed files |
| Hashed data files (`data/datasets/<id>/years/*`, `data/twins/<CC>/<level>/*`, `data/gaps/<CC>/<level>/*`, `data/relations/<CC>/<level>/*`): `public, max-age=31536000, immutable` | The app asks for them with `?v=<hash>` (the first 8 characters of the SHA-256 of the file; for relations, of its content without the time and the hash itself), so a changed file has a new address. A host that can read the query should do it only with `?v` (the nginx and Caddy samples do) |
| Every other data file (`data/**`, the basemap): `Cache-Control: no-cache` (revalidate with the ETag) | Their addresses are not versioned (the version is inside the file, `ai_docs/pipeline/database.md`), so a long lifetime would serve stale data |
| `/en/embed/*` and `/ro/embed/*`: `Content-Security-Policy: frame-ancestors *`, no `X-Frame-Options`; every other page: `frame-ancestors 'self'` | Only the embed map may be framed |
| CORS: none for same-origin data. A basemap on another origin needs `Access-Control-Allow-Origin`, `Access-Control-Allow-Headers: Range` and `Access-Control-Expose-Headers: Content-Range` | The browser reads it with Range |

## Checker

`tools/host/check-host.sh <base-url> [--basemap <folder-url>] [--place <id>]` (curl only) prints one line per check
(PASS, FAIL or SKIP and what it saw) and exits 1 if any check fails. The basemap is looked for at
`<base-url>basemap/basemap.pmtiles` and skipped when absent; `--basemap` names a folder on another origin and adds the
CORS checks. A `.pmtiles` path is taken from `data/catalog.json`.

## Trying it locally

`src/UI/e2e/static-server.mjs` has two options (off by default; the e2e suite does not use them):

```
cd src/UI && npm run build
node e2e/static-server.mjs dist/locatrix-web/browser 4436 --headers ../../tools/host/samples/_headers --compress &
tools/host/check-host.sh http://localhost:4436/        # all PASS (basemap and CORS SKIP)
```

`--headers <file>` applies a `_headers` file (path patterns with `*` and `:name`, `! Name` drops a header an earlier
rule set); `--compress` answers text files with brotli or gzip, never `.pmtiles` and never a Range request. Without
the options the checker reports the FAILs it should (compression, cache and framing headers).

## Running the e2e suite against a host

`E2E_BASE_URL=https://example.org/ npm run e2e` (in `src/UI`) skips the local server and opens `<url>en/` as the
base. Use it only against a host you run.

## Cloudflare Workers (the owner's choice, prepared, not deployed)

[tools/host/cloudflare/](../tools/host/cloudflare/) publishes `src/UI/dist/locatrix-web/browser/` as Workers static assets.
[worker.mjs](../tools/host/cloudflare/worker.mjs) does what static assets do not: Range on `.pmtiles` (they answer 200
with the whole file) and each language's deep links. No account id is stored in the repo.

| Command | What it does |
|---|---|
| `tools/host/deploy-cloudflare.sh --local` | Cloudflare's runtime on this machine, http://localhost:4214; no account |
| `tools/host/deploy-cloudflare.sh` | Publishes `clar-preview.<account>.workers.dev` (public) and runs the checker against it |
| `tools/host/deploy-cloudflare.sh --live` | Publishes `clar.<account>.workers.dev` |

Each builds first (`--no-build` skips it). Publishing needs a Cloudflare account and one `npx wrangler@4.173.1 login`.

- **Free plan** (checked 2026-12-21): 20,000 files a version, 25 MiB a file; requests answered by a static asset are
  free and unlimited, and the docs name no bandwidth cap. Worker requests (tile ranges, deep links, missing files):
  100,000 a day, then 429 on those addresses; 10 ms of CPU each. The site has about 10,900 files, none over 10 MB.
- **Basemap:** not published (896 MB, over the file limit); the app falls back to OpenFreeMap.
- **Checked in the local runtime** (2026-12-21): the checker passes and ranges of all seven archives equal the files'
  bytes. **Still open:** CPU time on the free plan and Range through the real network; the local runtime enforces neither.
- **Tests:** `node --test tools/host/cloudflare/worker-tests.mjs` (part of `build-test.sh`).

## Firebase Hosting (prepared, not deployed)

[firebase.json](../firebase.json) applies the rules above to `src/UI/dist/locatrix-web/browser/`. No project id is
stored in the repo. `tools/host/deploy-firebase.sh <project-id>` builds the app, deploys a 7-day preview channel and
runs the checker against it; add `--live` to publish the live site (run `firebase login` once first).

- **Basemap:** not published; the app falls back to OpenFreeMap.
- **Spark limits** (checked 2026-12-20): 10 GB storage, counting retained releases, and data transfer that the docs
  give as 10 GB/month but the pricing page as 360 MB/day. Over the transfer limit the site is disabled; over storage,
  deploys fail. The published folder is about 1.4 GB, so set the console to retain 2 releases.
- **Checked in the local emulator** (2026-12-20): everything passes except Range, which the emulator ignores.
  **Still open:** Range on `.pmtiles` on a real preview channel. The checker asks for br/gzip with its Range request
  and browsers ask for identity, so if only "not compressed" fails, repeat that request with
  `Accept-Encoding: identity`.

## Sample configurations

| File | Host | Status |
|---|---|---|
| `tools/host/samples/_headers` | Cloudflare Workers (copied by `deploy-cloudflare.sh`), Netlify (headers only; routing is configured there) | Rules **run** through `static-server.mjs --headers`: all PASS. Cloudflare's local runtime applies them too. Not tried on a real host. Not enough for Cloudflare Pages, which answers a Range request with 200. Netlify joins a header set by two rules and may not know `! Name`; on Netlify give the embed paths their own header set in `netlify.toml` |
| `tools/host/samples/nginx.conf` | nginx | Written to pass, **not run** (nginx is not installed here) |
| `tools/host/samples/Caddyfile` | Caddy 2 | Written to pass, **not run** (caddy is not installed here) |

Run `check-host.sh` against any real host before trusting its configuration.
