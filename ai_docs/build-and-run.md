# Build and Run

## What it is

Three root scripts written like the sibling repos' (`==> [n/N]` steps, `set -euo pipefail`): `build.sh` builds
everything, `build-test.sh` builds and checks/tests everything, `run.sh` starts the app. Verified on Node 26.13 / npm 12.2 / .NET SDK 10.0.401 (macOS).

## Key files / paths

- `build.sh` (no options): .NET restore, build `-warnaserror`; in `src/UI`: npm ci, production build. Renames
  node_modules before deleting it (`npm ci` hits ENOTEMPTY when Finder writes a .DS_Store mid-delete).
- `build-test.sh [--skip-tests] [--skip-e2e]`: runs `build.sh`, then `dotnet format --verify-no-changes`, .NET
  tests, format:check, lint, web tests, the e2e suite. Neither script runs the pipeline.
- `run.sh [--rebuild-data|--refresh-data] [--fetch-basemap]`: pipeline if asked or if `catalog.json` is missing; basemap
  extract if asked; starts `src/UI/scripts/basemap-server.mjs` on `data/basemap` (port 4211, `BASEMAP_PORT`), then
  `npm start -- --open` (`ng serve` proxies `/basemap` there via `proxy.conf.mjs`; the archive is never in a build).
- `global.json`: SDK 10.0.401 (`latestFeature`), test runner Microsoft.Testing.Platform.
- `.vscode/`: "Pipeline" (`Locatrix.Cli` launch profile `build`), "ng serve", "ng test"; tasks `run.sh`, `build.sh`, `build-test.sh`, `ng serve`, `ng test`.

## Commands

- Web (in `src/UI`): `npm start` (http://localhost:4210, fixed in angular.json; siblings use 4201–4209),
  `npm run format[:check]`, `npm run lint`, `npm test -- --watch=false` (Vitest), `npm run build` (budgets:
  initial ≤ 700 kB warn, 1.2 MB error).
- .NET (from the repo root): `dotnet build src/API/LocatrixApi/Locatrix.slnx`, `dotnet format …`,
  `dotnet test --solution src/API/LocatrixApi/Locatrix.slnx` (run from the root so global.json applies).
- Pipeline: `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build [--refresh] [--only <id>[,<id>…]] [--out <dir>] [--raw <dir>]`.
  Several ids in one run share caches (both flood artifacts: one analysis); an unknown id stops with exit 2. The CLI caps
  the GC heap at 3 GiB (`RuntimeHostConfigurationOption` in `Locatrix.Cli.csproj`; override with `DOTNET_GCHeapHardLimit`).
  Defaults: out `src/UI/public/data`, raw `data/raw`. With a warm cache, `ro-protected-area-share` alone took ~1 min (2026-12-02).
- Basemap (ADR-0019): `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- basemap [--maxzoom 15] [--bbox w,s,e,n]
  [--no-clip] [--build yyyymmdd] [--dry-run]` → `data/basemap/` (git-ignored): `basemap.pmtiles` (896 MB, ~1 min),
  `fonts/`, `sprites/`, `manifest.json`. Resumes a `.part`; needs ~1.4 GB free. Without it the maps fall back.
  Production (owner, 2026-12-02): copy `data/basemap/` to `<app root>/basemap/` on the app's host (Range/206, no
  re-compression; ADR-0019 "Production"), refreshed weekly.

## End-to-end suite (`src/UI/e2e`, Playwright)

- `npm run build && npm run e2e`: serves `dist/` on 4400 (`E2E_PORT`), Chromium with SwiftShader (MapLibre needs
  WebGL2). First time: `npx playwright install chromium`. External hosts blocked (no basemap); `E2E_NETWORK=1` allows them.
- Expected values are read from the built data, never typed in; a console error fails the test.
- `e2e/static-server.mjs` answers `Range` with 206 like a static host (PMTiles, ADR-0016); keep it that way.
- Report: `npx playwright show-report playwright-report`; failure traces in `test-results/`.

## Gotchas

- `cat` is aliased to bat and `ls` to eza on this machine: use `command cat` / `command ls` in scripts.
- zsh: never use `path` as a variable name (it overwrites PATH); unquoted `$var` is not word-split.
