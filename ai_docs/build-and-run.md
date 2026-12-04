# Build and Run

## What it is

Three root scripts written like the sibling repos' (`==> [n/N]` steps, `set -euo pipefail`): `build.sh` builds
everything, `build-test.sh` builds and checks/tests everything, `run.sh` starts the app. Verified on Node 26.13 / npm 12.2 / .NET SDK 10.0.401 (macOS).

## Key files / paths

- `build.sh` (no options): .NET restore, build `-warnaserror`; place files with `build --only places` only if
  `public/data/places` is missing (ADR-0037); in `src/UI`: npm ci, production build. Renames
  node_modules before deleting it (`npm ci` hits ENOTEMPTY when Finder writes a .DS_Store mid-delete).
- `build-test.sh [--skip-tests] [--skip-e2e]`: runs `build.sh`, then `dotnet format --verify-no-changes`, .NET
  tests, format:check, lint, web tests, the e2e suite. Neither script runs the pipeline.
- `run.sh [--lang en|ro|all] [--rebuild-data|--refresh-data] [--fetch-basemap]`: pipeline if asked or if `catalog.json`
  is missing; basemap extract if asked; starts `src/UI/scripts/basemap-server.mjs` on `data/basemap` (port 4211,
  `BASEMAP_PORT`), then `npm start -- --open` (English, `/en/`; `--lang ro`: `npm run start:ro`, `/ro/` on 4212; `all`:
  both, so the switch works). Each `ng serve` proxies `/basemap` (and the other language) via `proxy*.conf.mjs`.
- `global.json`: SDK 10.0.401 (`latestFeature`), test runner Microsoft.Testing.Platform.
- `.vscode/`: "Pipeline" (`Locatrix.Cli` launch profile `build`), "ng serve", "ng test"; tasks `run.sh`, `build.sh`, `build-test.sh`, `ng serve`, `ng test`.

- `tools/agents/`: wave scripts (locks, three-way merge of an agent clone; README there). Wave 11a (plan 04e) adds
  clone/status scripts and `check.sh`.

## Commands

- Web (in `src/UI`): `npm start` (http://localhost:4210/en/, fixed in angular.json; siblings use 4201–4209),
  `npm run start:ro` (4212/ro/), `npm run format[:check]`, `npm run lint`, `npm test -- --watch=false` (Vitest, English),
  `npm run build` (both languages, budgets per language: initial ≤ 700 kB warn, 1.2 MB error; then
  `scripts/finish-build.mjs`: `dist/locatrix-web/browser/{en,ro}/`, one `data/`, root `index.html`; ADR-0026),
  `npm run serve:dist` (that layout on 4213 like a host), `npm run extract-i18n`, `npm run i18n:missing` ([i18n](i18n.md)).
- .NET (from the repo root): `dotnet build src/API/LocatrixApi/Locatrix.slnx`, `dotnet format …`,
  `dotnet test --solution src/API/LocatrixApi/Locatrix.slnx` (run from the root so global.json applies).
- Pipeline: `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build [--refresh] [--only <id>[,<id>…]] [--no-dependents]
  [--changed[=strict]] [--dry-run] [--out <dir>] [--raw <dir>]` (ADR-0034). `--only` also rebuilds the derived datasets that
  read the ids, transitively (logged, report `run.dependents`; `--no-dependents` skips them); a boundary step id
  (`boundaries-lau`) forces that level, which is otherwise kept when code, geography and its cached source files are
  unchanged. `--changed` probes each step's recorded sources (CKAN, Eurostat, TEMPO, Last-Modified) and builds what changed
  or cannot be checked (`=strict`: only what changed); `--dry-run` only prints the check/selection.
  Several ids in one run share caches (both flood artifacts: one analysis); an unknown id stops with exit 2. The CLI caps
  the GC heap at 3 GiB (`RuntimeHostConfigurationOption` in `Locatrix.Cli.csproj`; override with `DOTNET_GCHeapHardLimit`).
  Defaults: out `src/UI/public/data`, raw `data/raw`.
  Skipping work today: `--only` (+ `--no-dependents`), `--changed`, kept boundaries. A full build is ~20 min, 714 s of
  it the flood analysis; wave 11a makes a plain `build` skip unchanged steps (input fingerprints) and caches the flood
  analysis. With a warm cache, `ro-protected-area-share` alone took ~1 min (2026-12-02).
- Contract (ADR-0033): after changing a `Locatrix.Domain` record or its doc comment, run
  `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- schema` (rewrites `schema/*.schema.json`; `--check` only compares)
  and `npm run schema:types` in `src/UI` (regenerates `interfaces/generated/artifacts.ts`); `npm run schema:check` (in
  `build-test.sh`) fails on a stale TS file or a hand-written interface that no longer matches.
- Dataset specs (ADR-0031): `Locatrix.BusinessLogic/Countries/<CC>/Specs/<category>/<id>.json`, embedded; a bad file, or a
  ratio input (dataset or indicator id) no builder declares, stops the CLI with exit 2 before any download.
- Basemap (ADR-0019): `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- basemap [--maxzoom 15] [--bbox w,s,e,n]
  [--no-clip] [--build yyyymmdd] [--dry-run]` → `data/basemap/` (git-ignored): `basemap.pmtiles` (896 MB, ~1 min),
  `fonts/`, `sprites/`, `manifest.json`. Resumes a `.part`; needs ~1.4 GB free. Without it the maps fall back.
  Production (owner, 2026-12-02): copy `data/basemap/` to `<app root>/basemap/` on the app's host (Range/206, no
  re-compression; ADR-0019 "Production"), refreshed weekly.

## End-to-end suite (`src/UI/e2e`, Playwright)

- `npm run build && npm run e2e`: serves `dist/` on 4400 (`E2E_PORT`), Chromium with SwiftShader (MapLibre needs
  WebGL2). First time: `npx playwright install chromium`. External hosts blocked (no basemap); `E2E_NETWORK=1` allows them.
- `baseURL` is `/en/`: specs open `page.goto('explore?…')` (no leading slash); `i18n.spec.ts` covers `/ro/`, the switch,
  the root page and old links (axe via the shared `e2e/axe.ts`).
- Expected values are read from the built data, never typed in; a console error fails the test.
- `e2e/static-server.mjs` behaves like the host ADR-0026 asks for (language folders with their own SPA fallback, one
  `data/`, root page for the rest, 404 for missing files) and answers `Range` with 206 (PMTiles, ADR-0016); keep it so.
- `e2e/a11y-axe.spec.ts`: axe-core WCAG 2.0–2.2 A/AA rules on every page (maps, God's Eye table, Analytics with and
  without places); a violation fails with its rule and selectors. `@axe-core/playwright` 4.14.1 is MPL-2.0, dev-only
  (never bundled), approved by the owner 2026-12-03; the runtime rule (MIT/Apache-2.0/BSD) is unchanged.
- Report: `npx playwright show-report playwright-report`; failure traces in `test-results/`.

## Gotchas

- `cat` is aliased to bat and `ls` to eza on this machine: use `command cat` / `command ls` in scripts.
- zsh: never use `path` as a variable name (it overwrites PATH); unquoted `$var` is not word-split.
