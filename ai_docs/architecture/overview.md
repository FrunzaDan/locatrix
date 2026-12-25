# Overview and glossary

Read when: you are new to the project, need the folder layout, or a term is unclear.
Last verified: 2026-12-25, 1c49b69d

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

Full tree: [README](../../README.md#repository-layout). Flow: sources → builders over `IRawStore` → `GeoMatcher` →
validate → `ArtifactPublisher` → `StaticDataSource` → signal stores → pages.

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
