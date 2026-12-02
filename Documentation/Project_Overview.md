# Locatrix — Project Overview

The product requirements (vision, users, capabilities, non-functional requirements) and where each part of
the system lives. Decisions with their sources: [ADR/](ADR/README.md) and [Research/](Research/); plan:
[Roadmap/](Roadmap/roadmap.md); how it is built: [ARCHITECTURE_AND_DESIGN.md](../ARCHITECTURE_AND_DESIGN.md).

## Vision
Locatrix is a Location Intelligence SaaS platform that aggregates public statistical and geographic data
(Romanian first, then other EU countries), harmonizes it to a consistent geographic reference system, and
lets non-technical users explore, compare, visualize, combine, and export it.

## Target users
- Business analysts (retail expansion, real estate, banking, consulting).
- Public-sector and NGO analysts.
- Journalists and researchers.
- Later: organizations combining their own data with public data.

## Core capabilities
| Area | Capability | Milestone |
|---|---|---|
| Discover | Searchable dataset catalog with metadata, licence, provenance | M1 |
| Explore | Interactive map (choropleth), indicator + period selection, entity details | M1 |
| Visualize | Time-series charts, ranking tables | M1 |
| Compare | Compare entities over time; correlation between two indicators | M1 (basic) |
| Export | CSV / GeoJSON of the current view | M1 |
| Export | Excel, PNG/PDF reports | M2 |
| Granularity | County (NUTS 3) maps; UAT data in tables | M1 |
| Granularity | UAT maps, locality data, spatial joins | M2 |
| Accounts | Auth, organizations, saved views | M2 |
| Private data | Upload CSV/XLSX, geocode/match, combine | M3 |
| Admin | Source and import status, data quality reports | M1 read-only, M2 interactive |

## Non-functional requirements
- **Data integrity**: no invented numbers. Every value traces back to a source file, fetch time, and
  dataset version. Unmatched or invalid rows are reported, never silently dropped.
- **Licensing**: only sources whose licence permits commercial reuse appear in production views.
  Attributions are shown in the UI.
- **Extensibility**: adding a dataset = adding a connector + catalog entry, with no changes to UI features.
- **Country-agnostic**: geography levels, codes, and boundaries come from data/configuration, not code.
- **Performance**: first map render < 2 s on broadband; published views < 5 MB.
- **UX**: modern B2B analytics look, responsive down to tablet, accessible (WCAG 2.1 AA as target).

## The building blocks

### 1. The data pipeline — `src/API/LocatrixApi/`
A .NET 10 console app (`Locatrix.Cli`) that downloads every source, matches it to the geographic reference,
validates it and publishes versioned JSON/GeoJSON artifacts. Laid out like the sibling repositories' APIs:
`Locatrix.Domain` (artifact contract), `Locatrix.BusinessLogic` (sources, builders, pipeline, publishing rules,
`Abstractions/`), `Locatrix.DataAccess` (download cache and publish folder), `Locatrix.Tests`. There is no
HTTP API yet (ADR-0001); it arrives in Milestone 2 as `Locatrix.WebAPI`.

### 2. The published data — `src/UI/public/data/`
`catalog.json`, `geo/<CC>/…`, `datasets/<id>/observations.json`, `overlays/<id>/features.geojson` and
`build-report.json` (ADR-0009). Committed to git, so the app runs without running the pipeline. This is the
app's only data store in Milestone 1; downloads are cached in `data/raw/` (git-ignored).

### 3. The UI — `src/UI/`
An Angular 22 single-page app that reads the published data: Dashboard, Explore, God's Eye, Datasets,
Analytics and Data operations. Laid out like the sibling repositories' UIs: `components/`, `services/`,
`interfaces/`, `utils/`, `constants/`, `testing/`.

### Setting it up
`./build.sh` builds everything, `./build-test.sh` builds and tests everything; `./run.sh` starts the app (and builds the data first when it is
missing). Details: [README](../README.md) and `ai_docs/build-and-run.md`.
