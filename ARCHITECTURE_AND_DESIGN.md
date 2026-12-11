# Architecture & Design

Status: **Milestone 1** (static data platform, ADR-0001). The Milestone 2+ target is in §8. Concept notes for
day-to-day work: `ai_docs/index.md`.

## 1. Context

```
 ┌──────────────── External sources (build time, HTTP) ─────────────┐
 │ Eurostat, INS TEMPO, data.gov.ro (CKAN), ANCPI/HDX, ANM, ANPM,   │
 │ USGS, OSM, ONRC, MF/ANAF, GTFS feeds, …  (catalog lists them all)│
 └───────────────┬──────────────────────────────────────────────────┘
 ┌───────────────▼───────────────────────────┐
 │ src/API/LocatrixApi/  .NET pipeline (CLI) │
 │  Sources → Raw cache → Normalize → Match  │
 │  geography → Validate → Publish           │
 └───────────────┬───────────────────────────┘
                 │ versioned static artifacts (JSON / GeoJSON / PMTiles)
 ┌───────────────▼───────────────────────────┐
 │ src/UI/public/data/  (bundle outside git) │
 └───────────────┬───────────────────────────┘
                 │ HTTPS (static host)
 ┌───────────────▼───────────────────────────┐      ┌──────────────────┐
 │ src/UI/  Angular 22 SPA                   │◄─────┤ basemap (PMTiles,│
 │  Dashboard · Explore · God's Eye · places │tiles │ OpenFreeMap      │
 │  Datasets · Analytics · Find · About · …  │      │ fallback)        │
 └───────────────────────────────────────────┘      └──────────────────┘
```

Requirements the design keeps:
- **Data integrity:** no invented numbers; every value traces to a source file, fetch time and dataset version.
  Unmatched or invalid rows are reported in the build report, never dropped silently.
- **Licences:** every source's licence and commercial-use status is recorded; attribution is shown with every value.
- **Country-agnostic:** levels, codes and boundaries come from the country pack and the catalog, not app code.
- **Extensible:** a new dataset is a spec file or a builder in a module; the UI renders whatever the catalog declares.
- **Performance and access:** first map render under 2 s on broadband; WCAG 2.2 AA (axe on every page).

## 2. Repository layout

Same layout as the owner's sibling repositories (ADR-0014); the folder tree is in the
[README](README.md#repository-layout).

Inside `Locatrix.BusinessLogic` the code is organised in modules (ADR-0059; map: `ai_docs/modules.md`):
`Core/` (engine; names no provider and no country), `Sources/<Provider>/` (providers any country can use),
`Products/` (built from published artifacts) and `Countries/<CC>/` (the pack, its geography, its publishers under
`Sources/<Publisher>/`, its `Specs/`). Namespaces equal folders and tests mirror the tree. Each module folder has a
README with its sources, ids and known source defects.

### Layers (backend)

| Project | References | Responsibility |
|---|---|---|
| `Locatrix.Domain` | nothing | The published artifact contract (records only). |
| `Locatrix.BusinessLogic` | Domain | Everything the pipeline decides: sources, parsers, geography, dataset/overlay builders, versioning and stale rules. Owns `Core/Abstractions/` (`IRawStore`, `IArtifactStore`). |
| `Locatrix.DataAccess` | BusinessLogic | The I/O behind the abstractions: `RawStore` (HTTP + on-disk cache) and `ArtifactFileStore` (publish folder). |
| `Locatrix.Cli` | BusinessLogic, DataAccess | `Program.cs`: arguments, `AddBusinessLogic()` + `AddDataAccess()`, runs `PipelineRunner`. |

`Locatrix.Tests/Architecture/` fails the test step if a project references a layer above it, or if `Core/` names a
module or a country.

## 3. Logical modules and where they live

Paths are relative to `src/API/LocatrixApi/` (backend) and `src/UI/src/app/` (frontend).

| Module | Location | Responsibility |
|---|---|---|
| Data sources | `Locatrix.BusinessLogic/Sources/<Provider>/`, `Countries/<CC>/Sources/<Publisher>/` | One module per provider or publisher with its `*.source.json` licences (`Core/Sources/SourceRegistry`); clients and parsers over `IRawStore`. |
| Ingestion | `Locatrix.DataAccess/Raw/RawStore` | Download with caching, checksum, retrieval time. |
| Processing | the same module folders, `Products/` | One dataset builder or spec kind per family: parse → normalize → match → validate. |
| Geography | `Core/Geography`, `Countries/<CC>/Geography`, `Locatrix.Domain/Geography` | Register, canonical ids, name normalization, matcher, boundary builders (ADR-0004, ADR-0011). |
| Catalog | `Locatrix.Domain/Catalog` → `catalog.json` | Dataset, source and indicator metadata, licence, provenance, status. |
| Publishing | `Core/Publishing` → `Locatrix.DataAccess/Artifacts` | Versions, stale handling, style validation, writes through `IArtifactStore`. |
| Export | `shared/export/` | CSV / GeoJSON / PNG of the current view, with credits (client side). |
| Pages | `features/<page>/` | Dashboard, Explore, God's Eye, place, category, datasets, Analytics, Find, About, admin (Data operations), embed. |
| Analytics | `shared/analytics/` | Comparisons, trends, correlations, insights (pure functions). |
| Visualization | `shared/map/`, `shared/charts/`, `shared/ui/` | Reusable map, chart, table and card components. |

## 4. Dataset pipeline (per dataset)

```
IDatasetBuilder.BuildAsync(context)
  1. Discover   – find resources (e.g. CKAN search for ANOFM months)
  2. Fetch      – IRawStore.GetAsync(url) → data/raw/<source>/<sha>.<ext> (cached, checksummed)
  3. Parse      – source-specific parser → raw records
  4. Normalize  – numbers, periods (ISO "2024" / "2024-06"), units
  5. Match      – GeoMatcher resolves geography → canonical ids; unmatched → issues
  6. Validate   – value ranges, duplicates, expected coverage, declared checks (ADR-0055)
  7. Derive     – optional aggregation (only for additive indicators)
  8. Publish    – observations.json + catalog entry + build-report entry
```
Adding a dataset = a spec file of an existing kind, or an `IDatasetBuilder` in its module (registered by the module
listed in `PipelineModules.All`); see `ai_docs/pipeline-specs.md`. The frontend needs no change.

Failures are **isolated per dataset**: a failed source gets status `failed` and issues in the build report; the
previous published version is kept, marked stale.

## 5. Data layers

| Layer | Milestone 1 storage | Content |
|---|---|---|
| 1. Original source data | `data/raw/` (git-ignored, re-downloadable) | Exact bytes as downloaded + `index.json` (url, sha256, retrievedAt) |
| 2. Normalized data | in memory during the build | Typed records with canonical geo ids |
| 3. Geographic reference | `public/data/geo/<CC>/` (`entities.json`, `boundaries-<level>.geojson`, `.pmtiles`) | Entities, hierarchy, codes; polygons |
| 4. Derived indicators | inside dataset observations, flagged in indicator metadata | e.g. county sums of UAT population |
| 5. Visualization-ready | `public/data/datasets/<id>/observations.json` (+ yearly files, ADR-0009), `places/`, `overlays/` | Compact observation arrays, place files, overlays |

In Milestone 2, layers 1–4 move to object storage + PostgreSQL/PostGIS (schemas `raw`, `core`, `geo`, `mart`) and
layer 5 becomes API responses and vector tiles.

## 6. Domain model and published artifact contract

The contract is the C# records in `Locatrix.Domain`; `Locatrix.Cli -- schema` generates the JSON Schemas in `schema/`,
every published file is validated against them, and the TypeScript interfaces are generated from them (ADR-0009,
ADR-0033; `ai_docs/artifact-contract.md`). Every artifact carries contract version 4 (ADR-0063); an optional field
older readers can ignore does not bump it. `catalog.json` is the compact core; notes and source URLs are in
`catalog-details.json`, translations in `catalog-texts/<lang>.json` (ADR-0044).

- **Source**: id, publisher, url, licence (`commercialUse`), the attribution shown with every value.
- **Dataset**: id, category, sources, geo levels, periods, indicators, status `published` \| `partial` \| `failed`
  (a failed build keeps the previous version, stale), version `<yyyyMMdd>-<sha8>`, provenance and flags.
- **Indicator**: unit, aggregation (`sum` or `none`), decimals, derived levels, formula (ratios, ADR-0012), observed or
  modelled (ADR-0041), traits such as sensitivity, direction and money basis (ADR-0048), concept and cited reference
  (ADR-0057).
- **GeoEntity**: canonical id (`RO`, `RO121`, `RO_1017`), level, name, parent, codes `[{scheme, value}]` (ADR-0063),
  former ids (ADR-0023). Milestone 2 adds validity dates, editions and change records (split, merge, rename).
- **Observation**: rows `[indicator, geo, period, value(, flag)]`, missing values omitted; a flag carries the source's
  status code with its label in the catalog.
- **Overlay**: points, lines or polygons with declared properties and style (ADR-0013), tiled as PMTiles when large
  (ADR-0016). **Place file**: one place's series and ranks (ADR-0037).
- **Build report**: per step status, rows read and published, and issues `{severity, code, message, context}`.
- **Private datasets (Milestone 3, design notes)**: `ownerOrganizationId` (null = public), same indicator and observation
  model; upload → raw store → column mapping → the same `GeoMatcher` → match report → publish to the tenant.

## 7. Frontend architecture

Feature folders (ADR-0062); specs sit beside their file:

```
src/UI/src/app/
├── app.ts / app.html / app.config.ts / app.routes.ts
├── core/          app-wide, no UI: config (APP_CONFIG, icons, languages, nav), data (LocatrixDataSource → StaticDataSource),
│                  stores, ids, theme (ThemeService, palette), i18n
├── shared/        used by two or more pages: ui, map, charts, indicators, analytics, colour, export, hover-card,
│                  place-preview, share, url, live
├── features/      one lazy-loaded folder per page (about, admin, analytics, category, dashboard, datasets, embed,
│                  explore, find, gods-eye, place): its children, page-provided services and helpers
├── shell/         the root's frame (navigation, global search, shortcuts, language and theme switches)
├── interfaces/    the published artifact contract, checked against schema/ (generated/, contract.ts; ADR-0033)
└── testing/       FakeDataSource for specs (fictional country "XX")
```
Dependency rules, enforced by ESLint `no-restricted-imports` (`src/UI/eslint.config.js`): `features → shared, core,
interfaces`; a page never imports another page or the shell; `shell → shared, core, interfaces`; `shared → core,
interfaces`; `core → interfaces`; `interfaces → nothing`; only specs import `testing/`.

- Signals for state, `HttpClient` + RxJS for loading, `toSignal`/`rxResource` bridging.
- `APP_CONFIG` (from `environment.ts`) holds the data base URL, basemap styles and default country: no hard-coded
  country in components.
- Map: MapLibre wrapper `lx-choropleth-map` (FeatureCollection, value map, colour scale); geometry is uploaded once,
  recolouring only updates paint expressions. MapLibre's worker is served from `vendor/maplibre/` (an `angular.json`
  asset, `setWorkerUrl`); without WebGL2 the page keeps working through its table view.
- UI kit: Angular Material + CDK (ADR-0010); icons are inline Material Symbols SVGs (`lx-icon`).
- Resources: `Resource.value()` throws in the error state, so derived signals read through `valueOf()`
  (`core/stores/resource-value.ts`) and views show `resource.error()`.

## 8. Target architecture (Milestone 2+)

- `src/API/LocatrixApi/Locatrix.WebAPI` (the siblings' host project name): ASP.NET Core 10, Minimal APIs
  grouped per module, built-in OpenAPI + Scalar UI, health checks, ProblemDetails.
- `Locatrix.DataAccess` gains EF Core 10 + Npgsql + NetTopologySuite (PostGIS) and migrations, behind new
  `Core/Abstractions/` in BusinessLogic.
- Modular monolith: modules (`Catalog`, `Geography`, `Observations`, `Ingestion`, `Identity`, `Uploads`) with internal
  services and explicit public interfaces. One deployable, one database, a schema per module.
- Background ingestion: hosted service + persisted job table (Hangfire/Quartz only if needed).
- Vector tiles: UAT boundaries are already PMTiles from the pipeline (ADR-0016); `ST_AsMVT` only if boundaries become
  dynamic.
- Frontend switches `DataSource` to `ApiDataSource`; feature code doesn't change.
- Docker Compose: `postgis/postgis`, API, web.
