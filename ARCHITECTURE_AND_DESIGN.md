# Architecture & Design

Status: **Milestone 1** (static data platform). Target architecture (Milestone 2+) is described at the end.

## 1. Context

```
 ┌──────────────── External sources ────────────────┐
 │ Eurostat API   INS TEMPO   data.gov.ro (CKAN)    │
 │ HDX + ANCPI (boundaries)   [later: ONRC, CLMS, OSM]
 └───────────────┬──────────────────────────────────┘
                 │ HTTP (build time)
 ┌───────────────▼───────────────────────────┐
 │ src/API/LocatrixApi/  .NET pipeline (CLI) │
 │  Sources → Raw cache → Normalize → Match  │
 │  geography → Validate → Publish           │
 └───────────────┬───────────────────────────┘
                 │ writes versioned static artifacts (JSON / GeoJSON)
 ┌───────────────▼───────────────────────────┐
 │ src/UI/public/data/                       │
 │  catalog.json, geo/RO/*, datasets/*,      │
 │  build-report.json                        │
 └───────────────┬───────────────────────────┘
                 │ HTTPS (static hosting / CDN)
 ┌───────────────▼───────────────────────────┐      ┌─────────────────┐
 │ src/UI/  Angular 22 SPA                   │◄─────┤ OpenFreeMap     │
 │  Dashboard · Explore · God's Eye ·        │tiles │ basemap tiles   │
 │  Datasets · Analytics · Admin             │      └─────────────────┘
 └───────────────────────────────────────────┘
```

## 2. Repository layout

The same layout as the sibling repositories (customer-management-system, imalo-education-webapp,
local-network-discovery); see ADR-0014.

```
/
├── src/
│   ├── API/LocatrixApi/             .NET 10 solution (Locatrix.slnx, Directory.Build.props, Directory.Packages.props)
│   │   ├── Locatrix.Domain/         artifact contract: catalog, geography, observations, build report
│   │   ├── Locatrix.BusinessLogic/  Abstractions/, sources, parsing, geography matching, builders, pipeline, publisher
│   │   ├── Locatrix.DataAccess/     implementations of the Abstractions: download cache, publish folder
│   │   ├── Locatrix.Cli/            console host and composition root for the pipeline
│   │   └── Locatrix.Tests/          xUnit v3, one folder per area (Architecture/ checks the layering)
│   └── UI/                          Angular 22 application (public/data holds the published artifacts)
├── Documentation/                   Project_Overview, Domain_Model, ADR/, Research/, Roadmap/
├── ai_docs/                         short working notes for AI assistants (see CLAUDE.md)
├── data/raw/                        downloaded source files (git-ignored cache)
├── build.sh, build-test.sh, run.sh  build / build+test / run tooling
├── global.json                      pinned .NET SDK
└── .vscode/                         shared launch/tasks/settings/extensions
```

### Layers (backend)

| Project | References | Responsibility |
|---|---|---|
| `Locatrix.Domain` | nothing | The published artifact contract (records only). |
| `Locatrix.BusinessLogic` | Domain | Everything the pipeline decides: sources, parsers, geography, dataset/overlay builders, versioning and stale rules (`ArtifactPublisher`). Owns `Abstractions/` (`IRawStore`, `IArtifactStore`). |
| `Locatrix.DataAccess` | BusinessLogic | The I/O behind the abstractions: `RawStore` (HTTP + on-disk cache) and `ArtifactFileStore` (publish folder). |
| `Locatrix.Cli` | BusinessLogic, DataAccess | `Program.cs`: argument parsing, `AddBusinessLogic()` + `AddDataAccess()`, runs `PipelineRunner`. |

`Locatrix.Tests/Architecture/LayerTests.cs` fails the test step if a project references a layer above it.

## 3. Logical modules and where they live

Paths are relative to `src/API/LocatrixApi/` (backend) and `src/UI/src/app/` (frontend).

| Module | Location | Responsibility |
|---|---|---|
| Data Sources | `Locatrix.BusinessLogic/Sources/*` | One folder per provider (Ckan, Eurostat, InsTempo) plus `SourceRegistry` (licences). Clients and raw parsing over `IRawStore`. |
| Data Ingestion | `Locatrix.DataAccess/Raw/RawStore` + `Cli` | Download with caching, checksum, retrieval timestamp. |
| Data Processing | `Locatrix.BusinessLogic/Datasets/*` | One **dataset builder** per dataset: parse → normalize → match → validate. |
| Geography | `Locatrix.BusinessLogic/Geography`, `Locatrix.Domain/Geography` | SIRUTA register, canonical ids, name normalization, matcher, county and UAT boundary builders (ADR-0004, ADR-0011). |
| Dataset Catalog | `Locatrix.Domain/Catalog` → `catalog.json` | Dataset, Source, Indicator metadata, licence, provenance, status. |
| Publishing | `Locatrix.BusinessLogic/Publishing` → `Locatrix.DataAccess/Artifacts` | Versions, stale handling, style validation; files written through `IArtifactStore`. |
| Indicators | `Locatrix.Domain/Catalog/IndicatorDefinition` | Measure definitions (unit, aggregation rule). |
| Export | `utils/export.ts` | CSV / GeoJSON export of current view (client side). |
| Data Explorer | `components/dataset-list`, `components/dataset-detail` | Catalog search, filters, dataset details. |
| Map Explorer | `components/explore` (+ `entity-panel`, `geo-value-table`) | Map, layers, indicator/period selection, entity details. |
| God's Eye | `components/gods-eye` (+ `place-dossier`, `overlay-feature-card`) + `utils/place-profile`, `utils/bivariate` | One full-screen map of every indicator, county → UAT switch on zoom, place search, basemap switch (3D buildings), place dossier, overlays from `catalog.overlays` with a feature card, bivariate mode, state in the URL. |
| Analytics | `components/analytics` (+ `compare-panel`, `correlation-panel`) + `utils/stats`, `utils/insights` | Comparisons, trends, correlations (pure functions). |
| Visualization | `components/choropleth-map`, `components/charts/*`, `kpi-card`, `bar-list`, … | Reusable map, chart, table, KPI components. |
| Administration | `components/admin` | Read-only build/import report. |

## 4. Dataset pipeline (per dataset)

```
IDatasetBuilder.BuildAsync(context)
  1. Discover   – find resources (e.g. CKAN search for ANOFM months)
  2. Fetch      – IRawStore.GetAsync(url) → data/raw/<source>/<sha>.<ext> (cached, checksummed)
  3. Parse      – source-specific parser → raw records
  4. Normalize  – numbers, periods (ISO "2024" / "2024-06"), units
  5. Match      – GeoMatcher resolves geography → canonical ids; unmatched → issues
  6. Validate   – value ranges, duplicates, expected entity coverage
  7. Derive     – optional aggregation (only for additive indicators)
  8. Publish    – observations.json + catalog entry + build-report entry
```
Adding a dataset = implementing `IDatasetBuilder` and registering it in `BusinessLogicDependencyInjection`. The frontend needs no change,
because it renders whatever indicators the catalog declares.

Failures are **isolated per dataset**: a failed source produces a `failed` status and issues in the build
report. The previous published version is kept (the build doesn't overwrite it with nothing).

## 5. Data layers

| Layer | Milestone 1 storage | Content |
|---|---|---|
| 1. Original source data | `data/raw/` (git-ignored, re-downloadable) | Exact bytes as downloaded + `index.json` (url, sha256, retrievedAt) |
| 2. Normalized data | in-memory records inside the build | Typed records with canonical geo ids |
| 3. Geographic reference | `public/data/geo/<CC>/entities.json`, `boundaries-<level>.geojson` | Entities, hierarchy, code crosswalk; polygons |
| 4. Derived indicators | inside dataset observations, flagged in indicator metadata | e.g. county sums of UAT population |
| 5. Visualization-ready | `public/data/datasets/<id>/observations.json` (+ `years/<yyyy>.json` over 5 MiB, ADR-0009) | Compact observation arrays |

In Milestone 2, layers 1–4 move to object storage + PostgreSQL/PostGIS (schemas `raw`, `core`, `geo`,
`mart`), and layer 5 becomes API responses and vector tiles.

## 6. Published artifact contract (schema version 1; the catalog is at 2)

Since wave 13 (ADR-0044) `catalog.json` is the compact core (`schemaVersion` 2): each provenance's `notes` and
`sourceUrls` moved to `catalog-details.json`, and the translations (`texts`) to `catalog-texts/<lang>.json` +
`<lang>.details.json`; all files of one build share `generatedAt`. The generated schemas in `schema/` are the contract;
the sketch below is the original shape.

```jsonc
// catalog.json
{ "schemaVersion": 1, "generatedAt": "...",
  "countries": [{ "code": "RO", "name": "Romania", "geographyEdition": "SIRUTA 2026-S1",
                  "levels": [{ "id": "nuts3", "name": "County", "hasBoundaries": true }, ...],
                  "entitiesPath": "geo/RO/entities.json",
                  "boundaries": { "nuts3": "geo/RO/boundaries-nuts3.geojson",
                                  "lau": "geo/RO/boundaries-lau.geojson" },
                  "boundarySources": { "nuts3": "hdx-ancpi", "lau": "ancpi-uat" },     // level → source id
                  "boundaryTiles"?: { "lau": { "path": "geo/RO/boundaries-lau.pmtiles", "layer": "lau",
                                     "minZoom": 0, "maxZoom": 10, "boundsPath": "geo/RO/bounds-lau.json" } } }],
                                                                     // ADR-0016 amendment: drawn instead of the GeoJSON
  "sources":  [{ "id": "eurostat", "name": "...", "url": "...", "licence": {...}, "attribution": "..." }],
  "datasets": [{ "id": "...", "title": "...", "category": "demographics", "sourceIds": ["eurostat"],
                 "countryCode": "RO", "geoLevels": ["nuts3"], "temporalResolution": "annual",
                 "periods": ["2014", ...], "indicators": [{ "id": "...", "unit": "persons", "aggregation": "sum", "formula"?: "...", ... }],
                 "status": "published", "version": "20261202-1a2b3c4d", "observationsPath": "datasets/<id>/observations.json",
                 "provenance": { "retrievedAt": "...", "sourceUrls": [...], "sourceUpdatedAt": "..." },
                 "flags"?: [{ "code": "p", "label": "provisional", "count": 86 }],    // ADR-0009 amendment
                 "licence"?: { "id": "ODbL-1.0", "name": "...", "url": "...", "commercialUse": "allowed" }, ... }],  // ADR-0018
  "overlays"?: [{ "id": "earthquakes", "title": "...", "geometry": "point", "sourceIds": ["usgs-comcat"],
                  "period": "1973–2026", "featureCount": 1046, "status": "published", "version": "...",
                  "path": "overlays/earthquakes/features.geojson",
                  "properties": [{ "id": "magnitude", "name": "Magnitude", "kind": "number", "decimals": 1 }, ...],
                  "style": { "sizeBy": "magnitude", "sizeDomain": [2.5, 8] },   // or colorBy + categories, measures
                  "provenance": { ... },                                          // ADR-0013
                  "tiles"?: { "path": "overlays/<id>/tiles.pmtiles", "layer": "<id>",   // ADR-0016: the map
                              "minZoom": 0, "maxZoom": 11 },                       // draws these instead
                  "licence"?: { ... } }] }                                        // ADR-0018: own licence (ODbL)

// datasets/<id>/observations.json   (columnar-ish rows to keep files small)
{ "datasetId": "...", "version": "...", "columns": ["indicator","geo","period","value"],
  "rows": [["population","RO111","2024",555957], ...] }
// with source status flags the columns end in "flag": [..., "value", "flag"], rows [..., 16800, "p"] or [..., null]

// overlays/<id>/features.geojson   (RFC 7946; every feature has id, name and only the declared properties)
{ "type": "FeatureCollection", "features": [{ "type": "Feature", "id": "us7000tyw8",
  "properties": { "id": "us7000tyw8", "name": "M 5.3 - ...", "magnitude": 5.3, ... }, "geometry": { ... } }] }

// overlays/<id>/tiles.pmtiles   (PMTiles v3, gzip MVT, one layer; read with HTTP Range requests; ADR-0016)
// geo/<CC>/boundaries-<level>.pmtiles   (same format; one feature per place with id and name; ADR-0016 amendment)
// geo/<CC>/bounds-<level>.json   { "level": "lau", "bounds": { "RO_1017": [w, s, e, n], ... } }
```
The C# records in `Locatrix.Domain` define this contract; the JSON Schemas in `schema/` are generated from them and every published file is validated against them, and the TypeScript interfaces in `src/UI/src/app/interfaces/` are checked against the schemas at compile time (ADR-0033). Changing it requires bumping `schemaVersion`;
adding an optional field that older readers can ignore does not (e.g. `boundarySources`, `formula` (ADR-0012),
`overlays` (ADR-0013), `tiles` and `boundaryTiles` (ADR-0016), `licence` (ADR-0018; also written into the observations
file and, with `attribution`, as foreign members of the overlay GeoJSON)).

## 7. Frontend architecture

The same folder layout as the sibling repositories' UIs:

```
src/UI/src/app/
├── app.ts / app.html / app.config.ts / app.routes.ts
├── components/    one folder per component: <name>.component.{ts,html,scss} (+ .spec.ts); pages are lazy-loaded
├── services/      LocatrixDataSource (abstract) → StaticDataSource; signal stores (catalog, geography, observations)
├── interfaces/    the published artifact contract, checked against schema/ (generated/, contract.ts; ADR-0033)
├── utils/         pure functions, unit-tested: analytics (stats, insights, place profile, bivariate), formatting, colour, export
├── constants/     APP_CONFIG token, navigation, icon paths
└── testing/       FakeDataSource for specs (fictional country "XX")
```
Dependency rules: `components → services, utils, interfaces, constants`; `services → interfaces, utils`;
`utils → interfaces`; `interfaces → nothing`. Pages never import each other; shared components never
inject services (they take inputs).

- Lazy-loaded routes per page (`loadComponent`).
- Signals for state, `HttpClient` + RxJS for loading, `toSignal`/`rxResource` bridging.
- `APP_CONFIG` injection token (from `environment.ts`) holds data base URL, basemap style URL, default
  country: no hard-coded country in components.
- Map: MapLibre wrapper `lx-choropleth-map` takes a FeatureCollection, a value map, and a color scale.
  Geometry is uploaded once; recoloring only updates paint expressions. MapLibre 6 loads its web worker
  from `vendor/maplibre/` (copied from `node_modules` by `angular.json`, registered with `setWorkerUrl`);
  without WebGL2 the component shows a notice and the page keeps working through its table view.
- UI kit: Angular Material + CDK (ADR-0010); icons are inline Material Symbols SVGs (`lx-icon`).
- Resources: `Resource.value()` throws in the error state, so derived signals read through `valueOf()`
  (`utils/resource-value.ts`) and views show `resource.error()` instead of crashing.

## 8. Target architecture (Milestone 2+)

- `src/API/LocatrixApi/Locatrix.WebAPI` (the siblings' host project name): ASP.NET Core 10, Minimal APIs
  grouped per module, built-in OpenAPI + Scalar UI, health checks, ProblemDetails.
- `src/API/LocatrixApi/Locatrix.DataAccess`: gains EF Core 10 + Npgsql + NetTopologySuite (PostGIS) and
  migrations, behind new `Abstractions/` in BusinessLogic.
- Modular monolith: module folders (`Catalog`, `Geography`, `Observations`, `Ingestion`, `Identity`, `Uploads`)
  with internal services and explicit public interfaces. One deployable, one database, a schema per module.
- Background ingestion: hosted service + persisted job table (Hangfire/Quartz only if needed).
- Vector tiles for UAT boundaries: done in M1 as PMTiles from the pipeline (ADR-0016 amendment); `ST_AsMVT` only if
  boundaries become dynamic.
- Frontend switches `DataSource` to `ApiDataSource`. Feature code doesn't change.
- Docker Compose: `postgis/postgis`, API, web.
