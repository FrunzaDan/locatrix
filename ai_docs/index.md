# Locatrix — Index

## What it is

A location-intelligence platform for public data (Romania first): a .NET 10 data pipeline downloads cited
sources, matches them to a geographic reference and publishes versioned JSON/GeoJSON artifacts; an Angular 22
SPA reads those static files (Dashboard, Explore, God's Eye map, Datasets, place pages, Analytics, About, Data operations; search in the shell).
Static-first (ADR-0001): no HTTP API or database until Milestone 2.

## Key files / paths

| Layer | Folder | Tech |
|---|---|---|
| UI | `src/UI/` | Angular 22 (standalone, zoneless, signals), Angular Material, MapLibre, ECharts, SCSS |
| API (pipeline) | `src/API/LocatrixApi/` | .NET 10 console pipeline, 4 projects + tests, laid out like the sibling repos (ADR-0014) |
| Data | `src/UI/public/data/` (published, committed), `data/raw/` (download cache, git-ignored) | JSON / GeoJSON files |

```
src/
  API/LocatrixApi/
    Locatrix.Domain/         # artifact contract: Catalog/, Geography/, Observations/, Build/ (IssueCodes)
    Locatrix.BusinessLogic/  # Abstractions/, Sources/, Text/, Geography/, Datasets/, Derived/, Overlays/, Tiles/, Pipeline/, Publishing/
    Locatrix.DataAccess/     # Raw/RawStore (HTTP + cache), Artifacts/ArtifactFileStore (publish folder), Configuration/
    Locatrix.Cli/            # Program.cs: composition root and the `build` command
    Locatrix.Tests/          # xUnit v3, one folder per area; Architecture/ checks the layering
  UI/src/app/                # components/, services/, interfaces/, utils/, constants/, testing/
Documentation/               # Project_Overview, Domain_Model, ADR/, Research/, Roadmap/
tools/agents/                # wave scripts: locks, merge of agent clones (dev only, no CI)
build.sh, build-test.sh, run.sh, global.json; .vscode/
```

## How it works

```
sources (Eurostat, INS TEMPO, data.gov.ro CKAN, HDX, ANCPI, ANM, ANPM, USGS)
  → BusinessLogic builders over IRawStore (DataAccess: HTTP + data/raw cache)
  → GeoMatcher → validate → ArtifactPublisher over IArtifactStore (DataAccess: src/UI/public/data)
  → Angular StaticDataSource → signal stores → pages
```

## Documented Concepts

- [api](api.md) — the .NET projects and layers, adding a dataset/ratio/overlay, geography matching, source validation.
- [database](database.md) — the published artifacts (the app's only data store), versions and statuses, the raw cache.
- [angular-frontend](angular-frontend.md) — folders and dependency rules, stores, UI kit, map, God's Eye, overlays, charts, colour.
- [build-and-run](build-and-run.md) — `build.sh`, `build-test.sh`, `run.sh`, npm/dotnet commands, the e2e suite, shell gotchas.
- [i18n](i18n.md) — languages: one `$localize` build per language (/en/, /ro/), marking conventions and area ids, translation files per agent, locale formats, `i18n:missing`.
- [status](status.md) — current state, known issues, open decisions, next tasks (finished work: `Documentation/Roadmap/history.md`; plan: `Documentation/Roadmap/roadmap.md`).
- [handoff](handoff.md) — where the last session stopped, owner decisions, an opening prompt for the next one.
- [learning_approach](learning_approach.md) — how these notes are written and grown.

## Glossary

- **UAT** — Romanian municipality (LAU); id `RO_<SIRUTA>`. **County** — NUTS 3; id e.g. `RO121`.
- **Artifact** — a published file (catalog, entities, boundaries, observations, overlay, build report).
- **Derived dataset** — a ratio of two published datasets (ADR-0012). **Overlay** — points/polygons that are not values of a place (ADR-0013).
- **Stale** — a dataset whose latest build failed; its previous version stays published.
- **PMTiles** — one-file archive of vector tiles read with HTTP Range requests; a tiled overlay's `tiles` (ADR-0016).
- **Place file** — `places/<CC>/<level>/<id>.json`: one place's series of every indicator and its latest rank, percentile
  and population-band rank (ADR-0037); read by the place page, the dossier and compare.
- **Changelog** — `changelog.json`: dataset/overlay versions added, changed or removed per build (ADR-0034 amendment).

## Gotchas / conventions

- No fake analytics: every figure traces to a catalog source and is shown with its attribution. Verify a
  source's capabilities and cite URLs in `Documentation/Research`.
- Fail loudly: problems go to `IssueLog` → build report → Data operations page. A failed dataset stays stale.
- No hard-coded country in the app (`APP_CONFIG.defaultCountry`, the catalog). Country-specific logic lives
  in the pipeline's country packs (`Countries/<CC>/`, `ICountryPack`, ADR-0032); generic pipeline code names no country.
- Backend: .NET 10 (ASP.NET Core, EF Core, PostgreSQL + PostGIS from M2), a modular monolith. No secrets in
  git; configuration from the environment.
- Licences: check every new npm/NuGet package (`npm view <pkg> license`); runtime UI deps must be MIT,
  Apache-2.0 or BSD. Data sources need a licence, a commercial-use status and an attribution string.
- C#: nullable, warnings are errors, `latest-recommended` analyzers, records for models, central package
  versions. TS: strict, no `any` (`$any` only in templates for DOM events), pure functions in `utils/`.
- Tests: parsers and analytics get unit tests from real sample data; UI specs use `FakeDataSource`.
- The owner handles git and CI: don't commit unless asked; read files before overwriting or deleting them.
