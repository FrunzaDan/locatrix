# Build and Run

## What it is

Three root scripts written like the sibling repos' (`==> [n/N]` steps, `set -euo pipefail`): `build.sh` builds
everything, `build-test.sh` builds and checks/tests everything, `run.sh` starts the app. Verified on Node 26.13 / npm 12.2 / .NET SDK 10.0.401 (macOS).

## Key files / paths

- `build.sh` (no options): .NET restore, build `-warnaserror`; place files with `build --only places` only if
  `public/data/places` is missing (ADR-0037); in `src/UI`: npm ci, production build. Renames
  node_modules before deleting it (`npm ci` hits ENOTEMPTY when Finder writes a .DS_Store mid-delete).
- `build-test.sh [--skip-tests] [--skip-e2e] [--changed]` (`--changed`: only the affected browser specs, see e2e-tests): runs `build.sh`, then `dotnet format --verify-no-changes`, .NET
  tests, format:check, lint, web tests, the e2e suite. Neither script runs the pipeline.
- `run.sh [--lang en|ro|all] [--rebuild-data|--refresh-data] [--fetch-basemap]`: pipeline if asked; if `catalog.json`
  is missing, the data bundle (`data-bundle.json` with a url), else the pipeline; basemap extract if asked; starts `src/UI/scripts/basemap-server.mjs` on `data/basemap` (port 4211,
  `BASEMAP_PORT`), then `npm start -- --open` (English, `/en/`; `--lang ro`: `npm run start:ro`, `/ro/` on 4212; `all`:
  both, so the switch works). Each `ng serve` proxies `/basemap` (and the other language) via `proxy*.conf.mjs`.
- `global.json`: SDK 10.0.401 (`latestFeature`), Microsoft.Testing.Platform. `.vscode/`: launch "Pipeline", "ng serve",
  "ng test" and a task per script. `tools/agents/`: wave scripts; protocol in [agent-waves](agent-waves.md).

## Commands

- Web (in `src/UI`): `npm start` (http://localhost:4210/en/, fixed in angular.json; siblings use 4201–4209),
  `npm run start:ro` (4212/ro/), `npm run format[:check]`, `npm run lint`, `npm test -- --watch=false` (Vitest, English),
  `npm run build` (both languages, budgets per language: initial ≤ 700 kB warn, 1.2 MB error; then
  `scripts/finish-build.mjs`: `dist/locatrix-web/browser/{en,ro}/`, one `data/`, root `index.html`; ADR-0026),
  `npm run serve:dist` (that layout on 4213 like a host), `npm run extract-i18n`, `npm run i18n:missing` ([i18n](i18n.md)),
  e2e: [e2e-tests](e2e-tests.md) (`npm run build && npm run e2e`); contract commands: [artifact-contract](artifact-contract.md).
- .NET (from the repo root): `dotnet build src/API/LocatrixApi/Locatrix.slnx`, `dotnet format …`,
  `dotnet test --solution src/API/LocatrixApi/Locatrix.slnx` (run from the root so global.json applies). Short of
  memory: `dotnet build … -m:1`, then `dotnet test --solution … --no-build` (never `-m:1` on `dotnet test`: zero tests run).
- Pipeline: `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build [--refresh] [--only <id>[,<id>…]] [--no-dependents]
  [--changed[=strict]] [--force] [--dry-run] [--out <dir>] [--raw <dir>]` (ADR-0034). `--only` also rebuilds the derived datasets that
  read the ids, transitively (logged, report `run.dependents`; `--no-dependents` skips them); a boundary step id
  (`boundaries-lau`) forces that level, which is otherwise kept when code, geography and its cached source files are
  unchanged. `--changed` probes each step's recorded sources (CKAN, Eurostat, TEMPO, Last-Modified) and builds what changed
  or cannot be checked (`=strict`: only what changed); `--dry-run` only prints the check/selection.
  Several ids in one run share caches (both flood artifacts: one analysis); an unknown id, an unknown option (`--dryrun`)
  or `--only`/`--out`/`--raw` without a value exits 2 before anything runs. GC heap capped at 3 GiB (`Locatrix.Cli.csproj`;
  `DOTNET_GCHeapHardLimit`). Defaults: out `src/UI/public/data`, raw `data/raw`.
  Skipping (ADR-0038): a plain `build` keeps every step whose fingerprint (code group, geography, spec, input datasets,
  source files) is unchanged ("kept (unchanged since …)"; a no-change build takes ~4 s). `--only <ids>` always rebuilds
  those ids (+ dependents); `--force` rebuilds everything; `--refresh` also recomputes the flood analysis (~12 min,
  else read from `data/raw/_computed`). The last log lines give ran/kept counts and the 15 slowest steps.
- Dataset specs (ADR-0031): `Locatrix.BusinessLogic/Countries/<CC>/Specs/<category>/<id>.json`, embedded; a bad file, or a
  ratio input (dataset or indicator id) no builder declares, stops the CLI with exit 2 before any download.
- Basemap (ADR-0019): `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- basemap [--maxzoom 15] [--bbox w,s,e,n]
  [--no-clip] [--build yyyymmdd] [--dry-run]` → `data/basemap/` (git-ignored): `basemap.pmtiles` (896 MB, ~1 min),
  `fonts/`, `sprites/`, `manifest.json`. Resumes a `.part`; needs ~1.4 GB free; without it the maps fall back.
  Production: `data/basemap/` → `<app root>/basemap/` (Range/206, weekly; ADR-0019 "Production").

- Data bundle (ADR-0039, accepted): `public/data` is outside git; `data-bundle.json` pins the version. `build.sh` and
  `run.sh` fetch it when missing; `tools/data/` (`pack.sh`, `fetch.sh`, `refresh.sh --dry-run`; README: releasing).

## Gotchas

- `cat` is aliased to bat and `ls` to eza on this machine: use `command cat` / `command ls` in scripts.
- zsh: never use `path` as a variable name (it overwrites PATH); unquoted `$var` is not word-split.
- Angular's persistent build cache is off (`angular.json` `cli.cache.enabled: false`, UX wave): with 41 translation
  files the localized `ng build` crashed in lmdb ("The environment is already closed"; one file holding the same units
  built). Do not turn it back on without a localized build. Never import `@angular/material/core` in `app.config.ts`:
  a ripple-options provider there pulled 31 kB into the initial bundle.

## Quick checks (inner loop)

- `./check.sh [web|dotnet] [--since <base-clone>] [paths…]`: only the changed files (explicit paths, else vs `--since`, else git `HEAD`): web = prettier, eslint, tsc, the matching specs; dotnet = build, `dotnet format --include`, the tests of the matching `Locatrix.Tests` folder. Prints seconds per step; `./build-test.sh` stays the full gate. Browser side: `npm run build` then `npm run e2e:changed` (src/UI).
- `[Trait("Category", "PublishedData")]` marks the test that reads every published file (~1.1 GB); `check.sh` excludes it (`--filter-not-trait`), `build-test.sh` runs it. xUnit v3 on MTP: `dotnet test --solution <sln> --no-build --filter-namespace 'Locatrix.Tests.Derived*'`.
