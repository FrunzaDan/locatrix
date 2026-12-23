# Locatrix — Index

## What it is

A location-intelligence platform for public data (Romania first): a .NET 10 pipeline downloads cited sources,
matches them to a geographic reference and publishes versioned JSON/GeoJSON/PMTiles artifacts; an Angular 22 SPA
reads those static files. Static-first (ADR-0001): no HTTP API or database until Milestone 2.

## Key files / paths

```
src/API/LocatrixApi/  Locatrix.Domain (artifact contract), .BusinessLogic (Core/, Sources/, Products/, Countries/<CC>/),
                      .DataAccess (RawStore, ArtifactFileStore), .Cli (`build`, `schema`, `basemap`), .Tests (xUnit v3)
src/UI/src/app/       core/, shared/, features/<page>/, shell/, interfaces/, testing/ (ADR-0062)
src/UI/public/data/   published data: a bundle outside git pinned by data-bundle.json (ADR-0039); data/raw/ = download cache
Documentation/        ADR/, Research/ (source evidence), Roadmap/ (roadmap, history), Hosting.md; tools/ (agents, data, host)
```

Full tree: [README](../README.md#repository-layout). Flow: sources → builders over `IRawStore` → `GeoMatcher` →
validate → `ArtifactPublisher` → `StaticDataSource` → signal stores → pages.

## Documented Concepts

Pipeline: [pipeline](pipeline.md) (layers, steps, keep/run) · [pipeline-refresh](pipeline-refresh.md) (what a refresh asks again, caches) · [modules](modules.md) (module map; which README holds
each source's defects) · [pipeline-specs](pipeline-specs.md) (adding data) · [spec-kinds](spec-kinds.md) (spec
kinds, declared checks) · [geography](geography.md) (matching, ids, packs, tiles) · [database](database.md)
(published files, versions, statuses) · [artifact-contract](artifact-contract.md) (records → schemas → TS) ·
[place-files](place-files.md) · [indicator-kind](indicator-kind.md) (observed vs modelled) ·
[analytics-links](analytics-links.md) (`links` step, changes) · [relations](relations.md) (every tested indicator per level, ADR-0090) · [twins](twins.md) · [clusters](clusters.md)
(neighbours, Moran's I) · [standouts](standouts.md) (size-and-wealth residuals) · [knowledge](knowledge.md) (concepts, relations, themes, ADR-0100) · [two-source-checks](two-source-checks.md) ·
[business-registers](business-registers.md) (ONRC, MF) · [rail-travel-time](rail-travel-time.md) (train time to the capital and the county seat).

Web: [web-structure](web-structure.md) (folders, rules, stores, UI kit) · [web-scroll](web-scroll.md) (what moves the page) · [web-map](web-map.md) ·
[gods-eye](gods-eye.md), [console](gods-eye-console.md), [time](gods-eye-time.md), [stations](gods-eye-stations.md), [train trips](gods-eye-trips.md), [city stops](gods-eye-city-stops.md),
[layer finder](gods-eye-layer-finder.md), [analyst](gods-eye-analyst.md) ·
[web-views](web-views.md) (player, images, embeds, Find, dashboard) · [web-value-views](web-value-views.md) ·
[web-analytics](web-analytics.md) (URLs, Links found, downloads, About) · [web-correlation](web-correlation.md) · [evidence](evidence.md) (the evidence ladder, ADR-0091) · [web-relations](web-relations.md) (What goes with…, Explain…) ·
[web-compare](web-compare.md) (`/compare`, up to three places) ·
[items](items.md) (records behind counts, "which ones?", ADR-0083) · [value-details](value-details.md) (ADR-0084) ·
[web-groups](web-groups.md) · [web-gaps](web-gaps.md) · [web-clusters](web-clusters.md) ·
[web-standouts](web-standouts.md) · [web-colour-a11y](web-colour-a11y.md) ·
[web-motion](web-motion.md) · [key-events](key-events.md) (events marked on time charts) ·
[place-page-search](place-page-search.md) · [i18n](i18n.md) · [language](language.md) (how the site speaks, word list).

Working on the repo: [build-and-run](build-and-run.md) · [e2e-tests](e2e-tests.md) · [e2e-specs](e2e-specs.md) ·
[agent-waves](agent-waves.md) · [status](status.md) (state, known issues) · [handoff](handoff.md) (owner's standing
rules) · [learning_approach](learning_approach.md) (how notes are written).

## Glossary

- **UAT** — Romanian municipality (LAU); id `RO_<SIRUTA>`. **County** — NUTS 3; id e.g. `RO121`.
- **Artifact** — a published file. **Derived dataset** — a ratio of published datasets (ADR-0012).
  **Overlay** — points/lines/polygons that are not values of a place (ADR-0013).
- **Stale** — a dataset whose latest build failed; its previous version stays published.
- **PMTiles** — one-file vector-tile archive read with HTTP Range requests (ADR-0016).
- **Place file** — `places/<CC>/<level>/<id>.json`: one place's series and ranks (ADR-0037); its datasets' credits list is in `places/<CC>/contents.json`.
- **Key event** — a cited date of the country's history (joining the EU) marked on time charts (ADR-0093).
- **Concept** — one thing that is measured, whoever measures it (ADR-0100). **Theme** — a question about a place, answered
  by a chain of concepts.
- **Module** — a pipeline folder with its module class and README, registered in `PipelineModules.All` (ADR-0059).

## Gotchas / conventions

- Two names: visitors see **Clar** (`appName`, `PublishedCredits.AppName`, every text in `src/locale`, specs and
  `Core/Localisation`); code, folders, namespaces, the repo, storage keys (`locatrix.*`) and User-Agents stay Locatrix.
- No fake analytics: every figure traces to a catalog source and is shown with its attribution. Verify a source's
  capabilities and cite URLs in `Documentation/Research`. Fail loudly: problems go to `IssueLog` → build report →
  Data operations; a failed dataset stays stale.
- More of a bad thing is never green (ADR-0097): deaths, divorces, losses, unemployment, crime (ADR-0098) get
  `lower-is-better`, totals too.
- Indicator traits (ADR-0048) only through `shared/indicators/indicator-traits.ts` (`isRanked`, `traitNotes`,
  `isForbiddenPair`: justice × civic and justice × identity), never by testing ids.
- People: only MPs and presidential candidates (ADR-0096) are named; nobody's age or birth date anywhere.
- No hard-coded country in the app (`APP_CONFIG`, the catalog); country logic lives in `Countries/<CC>/`
  (`ICountryPack`, ADR-0032). Population/area denominators come from the catalog's `concept` (ADR-0057).
- Numbers in the pipeline: parse only with `Text/Numbers.TryParseFinite` (enforced by `NumberParsingTests`).
- Licences: runtime UI deps MIT, Apache-2.0 or BSD (`npm view <pkg> license`); data sources need a licence, a
  commercial-use status and an attribution string.
- C#: nullable, warnings as errors, `latest-recommended` analyzers, records, central package versions. TS: strict, no
  `any`, pure functions in `shared/` or the page folder.
- Romanian catalog texts: one English text has one translation; two `Localisation/ro/*.json` files with the same key
  fail loading; at a merge keep one copy.
- Tests: parsers and analytics get unit tests from real sample data; UI specs use `FakeDataSource`.
- UI specs run isolated (`angular.json` → test `isolate: true`): jsdom 31.1+ takes its frame timer from the global
  `setTimeout`, so a spec that fakes it while a frame is due stops frames in its window for good; shared, that hung
  whichever spec ran next in the worker. Within one file, put timers back before a test that needs a frame.
- The owner handles git and CI: don't commit unless asked.
