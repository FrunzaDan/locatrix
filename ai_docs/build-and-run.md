# Build and Run

## What it is

Three root scripts written like the sibling repos' (`==> [n/N]` steps, `set -euo pipefail`): `build.sh` builds
everything, `build-test.sh` builds and checks/tests everything, `run.sh` starts the app. Verified on Node 26.13 / npm 12.2 / .NET SDK 10.0.401 (macOS).

## Key files / paths

- `build.sh` (no options): .NET restore, build `-warnaserror`; place files with `build --only places` only if
  `public/data/places` is missing (ADR-0037); in `src/UI`: npm ci, production build. Renames
  node_modules before deleting it (`npm ci` hits ENOTEMPTY when Finder writes a .DS_Store mid-delete).
- `build-test.sh [--full | --base <ref>] [--skip-tests] [--skip-e2e]`: `build.sh`, then .NET format and tests,
  format:check, lint, `tsc -p e2e/tsconfig.json` (Playwright only strips types), web tests (+ `node --test
  e2e/affected-tests.mjs`), e2e. Browser tiers (ADR-0072, [e2e-tests](e2e-tests.md)): default smoke + the specs
  affected by code since `--base` (default `HEAD`) and data since the last passing run; a wave's gate passes
  `--base <wave base>`; `--full` everything, before a data release or deploy. `--changed` is an alias of the default.
  Neither script runs the pipeline.
- `run.sh [--lang en|ro|all] [--rebuild-data|--refresh-data] [--fetch-basemap]`: data from the bundle when missing (else
  the pipeline), the basemap server on 4211 (`BASEMAP_PORT`), then `npm start` (`/en/` on 4210; `ro`: 4212; `all`: both,
  so the switch works); each `ng serve` proxies `/basemap` and the other language (`proxy*.conf.mjs`).
- `global.json`: SDK 10.0.401, Microsoft.Testing.Platform. `.vscode/`: launches and a task per script. `tools/agents/`:
  wave scripts ([agent-waves](agent-waves.md)).

## Commands

- Web (in `src/UI`): `npm start` (http://localhost:4210/en/, fixed in angular.json; siblings use 4201–4209),
  `npm run start:ro` (4212/ro/), `npm run format[:check]`, `npm run lint`, `npm test -- --watch=false` (Vitest, English),
  `npm run build` (`scripts/build.mjs`: holds the dist write lock; both languages, budgets per language: initial ≤ 700 kB
  warn, 1.2 MB error; then `scripts/finish-build.mjs`: `dist/locatrix-web/browser/{en,ro}/`, one `data/`, root `index.html`; ADR-0026),
  `npm run serve:dist` (that layout on 4213 like a host), `npm run extract-i18n`, `npm run i18n:missing` ([i18n](i18n.md)),
  e2e: [e2e-tests](e2e-tests.md) (`npm run build && npm run e2e`); contract commands: [artifact-contract](artifact-contract.md).
- .NET (from the repo root): `dotnet build src/API/LocatrixApi/Locatrix.slnx`, `dotnet format …`,
  `dotnet test --solution src/API/LocatrixApi/Locatrix.slnx` (run from the root so global.json applies). Short of
  memory: `dotnet build … -m:1`, then `dotnet test --solution … --no-build` (never `-m:1` on `dotnet test`: zero tests run).
- Pipeline: `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build [--refresh] [--only <id>[,<id>…]] [--no-dependents]
  [--changed[=strict]] [--force] [--keep <id>[,<id>…]] [--dry-run] [--out <dir>] [--raw <dir>]` (ADR-0034, ADR-0071). `--only` also rebuilds the derived datasets that
  read the ids, transitively (logged, report `run.dependents`; `--no-dependents` skips them); a boundary step id
  (`boundaries-lau`) forces that level, which is otherwise kept when code, geography and its cached source files are
  unchanged. `--changed` probes each step's recorded sources (CKAN, Eurostat, TEMPO, Last-Modified) and builds what changed
  or cannot be checked (`=strict`: only what changed); `--dry-run` only prints the check/selection.
  Ids in one run share caches (both flood artifacts: one analysis); an unknown id or option, a bad spec file or an
  undeclared ratio input exits 2 before anything runs. GC heap capped at 3 GiB. Defaults: out `src/UI/public/data`, raw `data/raw`.
  Skipping (ADR-0038): a plain `build` keeps every step whose fingerprint (code group, geography, spec, input datasets,
  source files) is unchanged ("kept (unchanged since …)"; a no-change build takes ~4 s). `--only <ids>` always rebuilds
  those ids (+ dependents); `--force` rebuilds everything; `--refresh` also recomputes the flood analysis (~12 min) and
  the climate reduction (else read from `data/raw/_computed`, keyed by their own code and packages only, ADR-0071).
  Comment-only edits rerun nothing. Dev loop: `--keep ro-flood-zones,ro-flood-zone-share` keeps those steps whatever
  changed (warning `build.kept-by-request`; not with `--force` or `--only` of the same id; `pack.sh` refuses the report).
  `--dry-run` also prints how many steps changed code and whether the flood analysis is cached for this code.
  The last log lines give ran/kept counts and the 15 slowest steps.
- Basemap (ADR-0019): `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- basemap [--maxzoom 15] [--bbox w,s,e,n]
  [--no-clip] [--build yyyymmdd] [--dry-run]` → `data/basemap/` (git-ignored): `basemap.pmtiles` (896 MB, ~1 min),
  `fonts/`, `sprites/`, `manifest.json`. Resumes a `.part`; needs ~1.4 GB free; without it the maps fall back.
  Production: `data/basemap/` → `<app root>/basemap/` (Range/206, weekly; ADR-0019).
- Data bundle (ADR-0039): `public/data` is outside git, pinned by `data-bundle.json`; `build.sh` and `run.sh` fetch it
  when missing; `tools/data/` (`pack.sh`, `fetch.sh`, `refresh.sh --dry-run`; its README: releasing a version).

## Gotchas

- `cat` is aliased to bat and `ls` to eza on this machine: use `command cat` / `command ls` in scripts.
- zsh: never name a variable `path` (it overwrites PATH); unquoted `$var` is not word-split.
- Angular's build cache is off (`cli.cache.enabled: false`): with 41+ translation files the localized `ng build`
  crashed in lmdb. Never import `@angular/material/core` in `app.config.ts` (a ripple provider added 31 kB to main).

## Quick checks (inner loop)

- `./check.sh [web|dotnet] [--since <base-clone>] [paths…]`: only the changed files (explicit paths, else vs `--since`, else git `HEAD`): web = prettier, eslint, tsc, the matching specs; dotnet = build, `dotnet format --include`, the tests of the matching `Locatrix.Tests` folder. Prints seconds per step; `./build-test.sh` stays the gate (`--full`: every browser spec). Browser side: `npm run build` then `npm run e2e:changed` (src/UI; smoke + affected).
- `[Trait("Category", "PublishedData")]` (reads every published file, ~1.1 GB): skipped by `check.sh`, run by `build-test.sh`.
