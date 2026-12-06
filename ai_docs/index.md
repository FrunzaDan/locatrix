# Locatrix — Index

## What it is

A location-intelligence platform for public data (Romania first): a .NET 10 data pipeline downloads cited
sources, matches them to a geographic reference and publishes versioned JSON/GeoJSON artifacts; an Angular 22
SPA reads those static files (Dashboard, Explore, God's Eye map, Datasets, place pages, Analytics, About, Data operations; search in the shell).
Static-first (ADR-0001): no HTTP API or database until Milestone 2.

## Key files / paths

UI `src/UI/` (Angular 22, Material, MapLibre, ECharts, SCSS); pipeline `src/API/LocatrixApi/` (.NET 10 console, 4 projects
+ tests, like the sibling repos, ADR-0014); data `src/UI/public/data/` (published; a bundle outside git, ADR-0039, pinned by `data-bundle.json`) and `data/raw/` (download cache, git-ignored).

Full tree: [README](../README.md#repository-layout).

```
src/API/LocatrixApi/  Locatrix.Domain (artifact contract), .BusinessLogic (Sources/, Datasets/, Overlays/, Tiles/, Pipeline/, Publishing/),
                      .DataAccess (RawStore, ArtifactFileStore), .Cli (Program.cs, `build`), .Tests (xUnit v3, Architecture/ checks layers)
src/UI/src/app/       components/, services/, interfaces/, utils/, constants/, testing/
Documentation/ (Project_Overview, ADR/, Research/, Roadmap/, Hosting); tools/agents/ (wave scripts, no CI); build.sh, build-test.sh, run.sh, global.json
```

## How it works

```
sources (Eurostat, INS TEMPO, data.gov.ro CKAN, HDX, ANCPI, ANM, ANPM, USGS, OSM, Wikidata, NASA FIRMS,
         Informatică Feroviară timetables, GTFS exporter positions (MIT))
  → BusinessLogic builders over IRawStore (DataAccess: HTTP + data/raw cache)
  → GeoMatcher → validate → ArtifactPublisher over IArtifactStore (DataAccess: src/UI/public/data)
  → Angular StaticDataSource → signal stores → pages
```

## Documented Concepts

Read only the notes the task needs. Pipeline (.NET):
- [pipeline](pipeline.md) — the .NET projects and layers, key files, the run and its steps.
- [pipeline-specs](pipeline-specs.md) — adding a dataset, ratio or overlay; spec files; Romanian texts. [spec-kinds](spec-kinds.md) — every spec-file kind and its members; declared checks (ADR-0055).
- [pipeline-sources](pipeline-sources.md) — source defects: downloads, FileGDB, population grid, Eurostat, USGS, ANPM, ANOFM, OSM, census tables.
- [pipeline-sources-ins](pipeline-sources-ins.md) — TEMPO matrices, UAT area, local budgets, population. [pipeline-sources-county](pipeline-sources-county.md) — county series, health lists, exams. [pipeline-sources-geo](pipeline-sources-geo.md) — Wikidata, INP, ANAR shapefiles, rail, FIRMS, ANCPI cadastre, PNRR chargers. [pipeline-sources-money](pipeline-sources-money.md) — EU projects and other public money (wave 15). [pipeline-sources-civic](pipeline-sources-civic.md) — elections, justice counts, MPs (sensitive, wave 15).
- [geography](geography.md) — matching, ids, country packs, levels, boundary tiles.
- [place-files](place-files.md) — the per-place files: builder, contract, rebuild.
- [database](database.md) — the published artifacts (the app's only data store), versions and statuses, the raw cache.
- [artifact-contract](artifact-contract.md) — C# records to JSON Schemas to generated TS, and the checks.
Web (Angular):
- [web-structure](web-structure.md) — folders, dependency rules, stores and data source, levels, freshness, UI kit, charts, languages.
- [web-map](web-map.md) — the map, level roles, basemap, tiled boundaries and overlays, attribution.
- [gods-eye](gods-eye.md) — the God's Eye page: fills, outlines, search, URL state, dossier, scenes.
- [web-views](web-views.md) — play through time, PNG downloads, print, `/embed/map`, dashboard (waves 11–13).
- [web-value-views](web-value-views.md) — values computed in the browser: change, difference, per inhabitant, per km².
- [indicator-kind](indicator-kind.md) — observed vs modelled indicators: specs, place files, labels, what skips them.
- [analytics-links](analytics-links.md) — the `links` step (ADR-0058): pairs tested per level, rules, families, caps, controls, within check, `links.json`.
- [two-source-checks](two-source-checks.md) — two sources counting the same thing: the `checks` step, artifact, tile.
- [web-analytics](web-analytics.md) — Explore and Analytics URLs, compare, correlation 2D/3D, copy link, downloads, About. [web-correlation](web-correlation.md) — correlation tabs, examples, gallery, residual map, paradox check. [web-groups](web-groups.md) — the Groups tab.
- [web-colour-a11y](web-colour-a11y.md) — rating colours, flags, coverage gaps, accessibility, motion. [web-motion](web-motion.md) — motion tokens, enter/leave classes, skeletons.
- [place-page-search](place-page-search.md) — place page, place files in the web app, global search, rank words, old ids.
- [i18n](i18n.md) — languages: one `$localize` build per language (/en/, /ro/), marking conventions and area ids, translation files per agent, locale formats, `i18n:missing`.
Working on the repo:
- [build-and-run](build-and-run.md) — `build.sh`, `build-test.sh`, `run.sh`, npm/dotnet commands, pipeline CLI, basemap, shell gotchas. [e2e-tests](e2e-tests.md) — the Playwright suite.
- [agent-waves](agent-waves.md) — parallel agents in APFS clones: the plan file, phase 0, scripts, locks, rules, report, merge steps.
- [status](status.md) — current state, last checks, known issues (done work: `Documentation/Roadmap/history.md`; open work and owner decisions: `Documentation/Roadmap/roadmap.md`).
- [handoff](handoff.md) — where the last session stopped, the owner's standing rules, an opening prompt. [learning_approach](learning_approach.md) — how notes are written.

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

- Indicator traits (ADR-0048): read them through `utils/indicator-traits.ts` (`isRanked`, `traitFormat`, `traitNotes`,
  `isForbiddenPair` (see below), `offeredInPickers` hides band bounds), never by testing ids; `indicatorScale` returns
  `unranked`, `categorical`, `notes`. `isForbiddenPair`: justice × civic and justice × identity (ADR-0048 amendment 2026-12-06).
- People: only MPs are named (`representation/<CC>.json`: name, party, group, official link, counters). Nobody's age or
  birth date anywhere; no other person's name (candidates, mayors, beneficiaries, firms' people).
- No fake analytics: every figure traces to a catalog source and is shown with its attribution. Verify a
  source's capabilities and cite URLs in `Documentation/Research`.
- Fail loudly: problems go to `IssueLog` → build report → Data operations page. A failed dataset stays stale.
- Numbers in the pipeline: parse only with `Text/Numbers.TryParseFinite` (NaN/±∞ refused), never `double.TryParse`;
  `Architecture/NumberParsingTests` enforces it.
- Population and area denominators come from the catalog's `concept` (ADR-0057); never list dataset ids for them in the
  environment: a new population dataset sets `concept` in its spec or builder.
- No hard-coded country in the app (`APP_CONFIG.defaultCountry`, the catalog). Country-specific logic lives
  in the pipeline's country packs (`Countries/<CC>/`, `ICountryPack`, ADR-0032); generic pipeline code names no country.
- Backend: .NET 10 (ASP.NET Core, EF Core, PostgreSQL + PostGIS from M2), a modular monolith. No secrets in
  git; configuration from the environment.
- Licences: check every new npm/NuGet package (`npm view <pkg> license`); runtime UI deps must be MIT,
  Apache-2.0 or BSD. Data sources need a licence, a commercial-use status and an attribution string.
- C#: nullable, warnings are errors, `latest-recommended` analyzers, records for models, central package
  versions. TS: strict, no `any` (`$any` only in templates for DOM events), pure functions in `utils/`.
- Romanian texts: one English text has one translation everywhere. Two `Localisation/ro/*.json` files with the same
  key fail loading (even when identical), and a spec unit translated differently ("rooms") fails `catalog-texts`;
  at a merge keep one copy.
- Tests: parsers and analytics get unit tests from real sample data; UI specs use `FakeDataSource`. The owner handles git and CI: don't commit unless asked; read files before overwriting or deleting them.
