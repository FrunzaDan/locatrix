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
local-network-discovery); see ADR-0014. The folder tree is in the [README](README.md#repository-layout).

Inside `Locatrix.BusinessLogic` the code is organised in modules (ADR-0059; map: `ai_docs/modules.md`):
`Core/` (engine; names no provider and no country), `Sources/<Provider>/` (providers any country can use),
`Products/` (built from published artifacts) and `Countries/<CC>/` (the pack, its geography, its publishers under
`Sources/<Publisher>/`, its `Specs/`). Namespaces equal folders and tests mirror the tree. Each module folder has its
own README with its sources, ids and known source defects.

### Layers (backend)

| Project | References | Responsibility |
|---|---|---|
| `Locatrix.Domain` | nothing | The published artifact contract (records only). |
| `Locatrix.BusinessLogic` | Domain | Everything the pipeline decides: sources, parsers, geography, dataset/overlay builders, versioning and stale rules (`ArtifactPublisher`). Owns `Core/Abstractions/` (`IRawStore`, `IArtifactStore`). |
| `Locatrix.DataAccess` | BusinessLogic | The I/O behind the abstractions: `RawStore` (HTTP + on-disk cache) and `ArtifactFileStore` (publish folder). |
| `Locatrix.Cli` | BusinessLogic, DataAccess | `Program.cs`: argument parsing, `AddBusinessLogic()` + `AddDataAccess()`, runs `PipelineRunner`. |

`Locatrix.Tests/Architecture/LayerTests.cs` fails the test step if a project references a layer above it.

## 3. Logical modules and where they live

Paths are relative to `src/API/LocatrixApi/` (backend) and `src/UI/src/app/` (frontend).

| Module | Location | Responsibility |
|---|---|---|
| Data Sources | `Locatrix.BusinessLogic/Sources/<Provider>/`, `Countries/<CC>/Sources/<Publisher>/` | One module folder per provider or publisher (Ckan, Eurostat, Osm, ... / Ins, Aep, Mdlpa, ...) with its `*.source.json` licences (`Core/Sources`: `SourceRegistry`). Clients and raw parsing over `IRawStore`. |
| Data Ingestion | `Locatrix.DataAccess/Raw/RawStore` + `Cli` | Download with caching, checksum, retrieval timestamp. |
| Data Processing | the same module folders, `Products/` | One **dataset builder** per dataset (or one spec kind per family): parse → normalize → match → validate. |
| Geography | `Locatrix.BusinessLogic/Core/Geography`, `Countries/<CC>/Geography`, `Locatrix.Domain/Geography` | SIRUTA register, canonical ids, name normalization, matcher, county and UAT boundary builders (ADR-0004, ADR-0011). |
| Dataset Catalog | `Locatrix.Domain/Catalog` → `catalog.json` | Dataset, Source, Indicator metadata, licence, provenance, status. |
| Publishing | `Locatrix.BusinessLogic/Core/Publishing` → `Locatrix.DataAccess/Artifacts` | Versions, stale handling, style validation; files written through `IArtifactStore`. |
| Indicators | `Locatrix.Domain/Catalog/IndicatorDefinition` | Measure definitions (unit, aggregation rule). |
| Export | `shared/export/export.ts` | CSV / GeoJSON export of current view (client side). |
| Data Explorer | `features/datasets` (`dataset-list`, `dataset-detail`) | Catalog search, filters, dataset details. |
| Map Explorer | `features/explore` (+ `entity-panel`), `shared/ui/geo-value-table` | Map, layers, indicator/period selection, entity details. |
| God's Eye | `features/gods-eye` (+ `dossier`, `overlays`, `live`, `scenes`, `timetable`) + `shared/analytics/place-profile`, `shared/analytics/bivariate` | One full-screen map of every indicator, county → UAT switch on zoom, place search, basemap switch (3D buildings), place dossier, overlays from `catalog.overlays` with a feature card, bivariate mode, state in the URL. |
| Analytics | `features/analytics` (+ `compare`, `correlation`, `groups`, `links`) + `shared/analytics/stats`, `shared/analytics/insights` | Comparisons, trends, correlations (pure functions). |
| Visualization | `shared/map/choropleth-map`, `shared/charts/*`, `shared/ui/kpi-card`, … | Reusable map, chart, table, KPI components. |
| Administration | `features/admin` | Read-only build/import report. |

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

## 6. Domain model and published artifact contract

The contract is the C# records in `Locatrix.Domain`; `Locatrix.Cli -- schema` generates the JSON Schemas in `schema/`,
every published file is validated against them, and the TypeScript interfaces are generated from them and checked at
compile time (ADR-0009, ADR-0033; `ai_docs/artifact-contract.md`). Changing a shape bumps `schemaVersion`; an optional
field older readers can ignore does not. The catalog is at version 3 (ADR-0044 and later): `catalog.json` is the compact core,
notes and source URLs are in `catalog-details.json`, translations in `catalog-texts/<lang>.json`.

- **Source**: id, publisher, url, licence (`commercialUse`), the attribution shown with every value.
- **Dataset**: id, category, sources, geo levels, periods, indicators, status `published` \| `partial` \| `failed`
  (a failed build keeps the previous version, stale), version `<yyyyMMdd>-<sha8>`, provenance and flags.
- **Indicator**: unit, aggregation (`sum` or `none`), decimals, derived levels, formula (ratios, ADR-0012), observed or
  modelled (ADR-0041), traits such as sensitivity, direction and money basis (ADR-0048).
- **GeoEntity**: canonical id (`RO`, `RO121`, `RO_1017`), level, name, parent, codes (SIRUTA, NUTS, LAU), former ids
  (ADR-0023). Milestone 2 adds validity dates, editions and change records (split, merge, rename) in PostGIS.
- **Observation**: rows `[indicator, geo, period, value(, flag)]`, missing values omitted; a flag carries the source's
  status code with its label in the catalog.
- **Overlay**: points, lines or polygons with declared properties and style (ADR-0013), tiled as PMTiles when large
  (ADR-0016). **Place file**: one place's series and ranks (ADR-0037).
- **Build report**: per step status, rows read and published, and issues `{severity, code, message, context}`.
- **Private datasets (Milestone 3, design notes)**: `ownerOrganizationId` (null = public), same indicator and observation
  model; upload → raw store → column mapping → the same `GeoMatcher` → match report for review → publish to the tenant.

## 7. Frontend architecture

Feature folders (ADR-0062, amending ADR-0014's sibling layout); specs sit beside their file:

```
src/UI/src/app/
├── app.ts / app.html / app.config.ts / app.routes.ts
├── core/          app-wide, no UI: config (APP_CONFIG, icons, languages, nav), data (LocatrixDataSource → StaticDataSource),
│                  stores (catalog, geography, place, freshness, nav state), theme (ThemeService, palette), i18n (locale, format)
├── shared/        used by two or more pages: ui, map, charts, indicators, analytics (ObservationStore, stats, insights,
│                  value views), colour, export, url, live
├── features/      one folder per page (about, admin, analytics, dashboard, datasets, embed, explore, gods-eye, place):
│                  its children, page-provided services and helpers; pages are lazy-loaded
├── shell/         the root's frame (navigation, global search, shortcuts, language and theme switches)
├── interfaces/    the published artifact contract, checked against schema/ (generated/, contract.ts; ADR-0033)
└── testing/       FakeDataSource for specs (fictional country "XX")
```
Dependency rules, enforced by ESLint `no-restricted-imports` (`src/UI/eslint.config.js`): `features → shared, core,
interfaces`; a page never imports another page or the shell; `shell → shared, core, interfaces`; `shared → core,
interfaces`; `core → interfaces`; `interfaces → nothing`; only specs import `testing/`.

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
  (`core/stores/resource-value.ts`) and views show `resource.error()` instead of crashing.

## 8. Target architecture (Milestone 2+)

- `src/API/LocatrixApi/Locatrix.WebAPI` (the siblings' host project name): ASP.NET Core 10, Minimal APIs
  grouped per module, built-in OpenAPI + Scalar UI, health checks, ProblemDetails.
- `src/API/LocatrixApi/Locatrix.DataAccess`: gains EF Core 10 + Npgsql + NetTopologySuite (PostGIS) and
  migrations, behind new `Core/Abstractions/` in BusinessLogic.
- Modular monolith: module folders (`Catalog`, `Geography`, `Observations`, `Ingestion`, `Identity`, `Uploads`)
  with internal services and explicit public interfaces. One deployable, one database, a schema per module.
- Background ingestion: hosted service + persisted job table (Hangfire/Quartz only if needed).
- Vector tiles for UAT boundaries: done in M1 as PMTiles from the pipeline (ADR-0016 amendment); `ST_AsMVT` only if
  boundaries become dynamic.
- Frontend switches `DataSource` to `ApiDataSource`. Feature code doesn't change.
- Docker Compose: `postgis/postgis`, API, web.
