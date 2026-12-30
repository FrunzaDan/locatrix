# Build and Run

Read when: you need a script, a command or its options.
Last verified: 2026-12-25, 1c49b69d

## What it is

Root scripts: `build.sh` builds everything, `test.sh` checks/tests everything, `build-test.sh` does both,
`publish.sh` puts the finished web app in `output/site/`, `run.sh` starts the
app, `check.sh` checks only changed files. None of the build and test scripts runs the pipeline.

## Scripts

- `build.sh`: .NET build `-warnaserror`; fetches the data bundle when missing; `npm ci` + production build.
- `build-test.sh [--full | --base <ref>] [--skip-tests] [--skip-e2e]`: build, .NET format and tests, web format,
  lint, e2e type check, web tests, e2e. Browser tiers (ADR-0072, [e2e-tests](../testing/e2e-tests.md)): default smoke + affected
  since `--base` (default `HEAD`); `--full` before a data release or deploy.
- `test.sh`: `build-test.sh` without `build.sh` (which is `test.sh --build`), same options. Compiles what changed in .NET, and makes
  the web production build only when the browser tests run.
- `publish.sh`: `build.sh`, then a copy of the web build and its data in `output/site/` (git-ignored; a clone on macOS, so no extra
  space). Without the basemap. Deploying stays with `tools/host/`.
- `run.sh [--lang ro|en|all] [--rebuild-data|--refresh-data] [--fetch-basemap]`: basemap server on 4211, app on 4212
  (`/ro/`, the default), 4210 (`/en/`).
- `scripts/common.sh`: what the root scripts (not `check.sh`) share: steps, failure messages, tool checks. Same file in the sibling repos.
- `check.sh [web|dotnet] [--since <base>] [paths…]`: prettier, eslint, tsc and matching specs, or build, format and
  the matching test folder. Skips `[Trait("Category", "PublishedData")]` tests (they read every published file).

## Commands

- Web (`src/UI`): `npm start`, `npm run start:ro`, `npm run format[:check]`, `npm run lint`,
  `npm test -- --watch=false` (Vitest), `npm run build` (both languages, holds the dist lock; initial bundle warns at 695 kB, fails at 720 kB),
  `npm run serve:dist` (4213, host layout), `npm run extract-i18n`, `npm run i18n:missing`, `npm run e2e`.
- .NET (repo root, so `global.json` applies): `dotnet build src/API/LocatrixApi/Locatrix.slnx`,
  `dotnet test --solution src/API/LocatrixApi/Locatrix.slnx`. Short of memory: `dotnet build … -m:1`, then
  `dotnet test … --no-build` (never `-m:1` on `dotnet test`: zero tests run).
- Pipeline: `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build [--only <ids>] [--no-dependents]
  [--changed[=strict]] [--force] [--refresh] [--keep <ids>] [--dry-run] [--out <dir>] [--raw <dir>]`.
  - A plain `build` keeps every step whose fingerprint is unchanged and whose published files still have their
    recorded SHA-256 (ADR-0038; the re-hash is logged as "Published files hashed").
  - `--only` rebuilds those ids and the derived datasets that read them; a boundary id (`boundaries-lau`) forces it.
  - `--changed` probes the recorded sources of datasets, overlays, `transit` and `timetables`, and also runs steps whose
    code changed; it downloads only files their server no longer has as cached; `representation` and `logos` are only named
    as not checked ([pipeline](../pipeline/pipeline.md)); `--refresh` downloads everything again and recomputes the flood analysis
    (~12 min) and climate reduction; `--keep` keeps steps whatever changed (`pack.sh` refuses that report);
    `--dry-run` prints the selection and why. Bad ids, options or spec files exit 2 before anything runs.
  - Floods rebuild together: `--only ro-flood-zones,ro-flood-zone-share`.
- Basemap (ADR-0019): `… Locatrix.Cli -- basemap [--maxzoom 15] [--bbox w,s,e,n]` → `data/basemap/` (896 MB).
- Data bundle (ADR-0039): `tools/data/` (`pack.sh`, `fetch.sh`; README: releasing a version). A release only on the
  owner's word.

## Gotchas

- `cat` is aliased to bat and `ls` to eza: use `command cat` / `command ls`. zsh: never name a variable `path`;
  quote globs (`--include='*.ts'`).
- Angular's build cache is off (the localized build crashed in lmdb).
- New dataset or text: `CatalogLocaliserTests` and `Every_ratio_input_is_a_published_indicator` read the published
  catalog and fail until the data is rebuilt.
