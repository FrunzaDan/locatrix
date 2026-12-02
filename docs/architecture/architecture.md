# Architecture

Status: **Milestone 1** (static data platform). Target architecture (Milestone 2+) is described at the end.

## 1. Context

```
 ┌──────────────── External sources ────────────────┐
 │ Eurostat API   INS TEMPO   data.gov.ro (CKAN)    │
 │ HDX + ANCPI (boundaries)   [later: ONRC, CLMS, OSM]
 └───────────────┬──────────────────────────────────┘
                 │ HTTP (build time)
 ┌───────────────▼───────────────────────────┐
 │ platform/  .NET 10 data pipeline (CLI)    │
 │  Sources → Raw cache → Normalize → Match  │
 │  geography → Validate → Publish           │
 └───────────────┬───────────────────────────┘
                 │ writes versioned static artifacts (JSON / GeoJSON)
 ┌───────────────▼───────────────────────────┐
 │ apps/web/public/data/                     │
 │  catalog.json, geo/RO/*, datasets/*,      │
 │  build-report.json                        │
 └───────────────┬───────────────────────────┘
                 │ HTTPS (static hosting / CDN)
 ┌───────────────▼───────────────────────────┐      ┌─────────────────┐
 │ apps/web  Angular 22 SPA                  │◄─────┤ OpenFreeMap     │
 │  Dashboard · Explore · God's Eye ·        │tiles │ basemap tiles   │
 │  Datasets · Analytics · Admin             │      └─────────────────┘
 └───────────────────────────────────────────┘
```

## 2. Repository layout

```
/
├── apps/web/                Angular application
├── platform/                .NET 10 solution (Locatrix.slnx)
│   ├── src/Locatrix.Domain        domain model (catalog, geography, observations)
│   ├── src/Locatrix.Ingestion     connectors, parsing, normalization, geography matching, publishing
│   ├── src/Locatrix.Cli           console host for the pipeline
│   └── tests/Locatrix.Ingestion.Tests
├── data/raw/                downloaded source files (git-ignored cache)
├── docs/                    research, architecture, ADRs, roadmap
└── ai_docs/                 short working notes for AI assistants (see CLAUDE.md)
```

## 3. Logical modules and where they live

| Module | Milestone 1 location | Responsibility |
|---|---|---|
| Data Sources | `Locatrix.Ingestion/Sources/*` | One folder per provider (Eurostat, InsTempo, DataGovRo, Hdx). HTTP clients and raw parsing. |
| Data Ingestion | `Locatrix.Ingestion/Raw` + `Cli` | Download with caching, checksum, retrieval timestamp. |
| Data Processing | `Locatrix.Ingestion/Datasets/*` | One **dataset builder** per dataset: parse → normalize → match → validate. |
| Geography | `Locatrix.Ingestion/Geography`, `Domain/Geography` | SIRUTA register, canonical ids, name normalization, matcher, county and UAT boundary builders (ADR-0004, ADR-0011). |
| Dataset Catalog | `Domain/Catalog` → `catalog.json` | Dataset, Source, Indicator metadata, licence, provenance, status. |
| Indicators | `Domain/Catalog/IndicatorDefinition` | Measure definitions (unit, aggregation rule). |
| Export | `apps/web/src/app/shared/util/export` | CSV / GeoJSON export of current view (client side). |
| Data Explorer | `features/datasets` | Catalog search, filters, dataset details. |
| Map Explorer | `features/explore` | Map, layers, indicator/period selection, entity details. |
| God's Eye | `features/gods-eye` + `domain/analytics/place-profile`, `bivariate` | One full-screen map of every indicator, county → UAT switch on zoom, place search, basemap switch (3D buildings), place dossier, overlays from `catalog.overlays` with a feature card, bivariate mode, state in the URL. |
| Analytics | `features/analytics` + `domain/analytics` | Comparisons, trends, correlations (pure functions). |
| Visualization | `shared/ui` | Reusable map, chart, table, KPI components. |
| Administration | `features/admin` | Read-only build/import report. |

## 4. Dataset pipeline (per dataset)

```
IDatasetBuilder.BuildAsync(context)
  1. Discover   – find resources (e.g. CKAN search for ANOFM months)
  2. Fetch      – RawStore.GetAsync(url) → data/raw/<source>/<sha>.<ext> (cached, checksummed)
  3. Parse      – source-specific parser → raw records
  4. Normalize  – numbers, periods (ISO "2024" / "2024-06"), units
  5. Match      – GeoMatcher resolves geography → canonical ids; unmatched → issues
  6. Validate   – value ranges, duplicates, expected entity coverage
  7. Derive     – optional aggregation (only for additive indicators)
  8. Publish    – observations.json + catalog entry + build-report entry
```
Adding a dataset = implementing `IDatasetBuilder` and registering it. The frontend needs no change,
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
| 5. Visualization-ready | `public/data/datasets/<id>/observations.json` | Compact observation arrays |

In Milestone 2, layers 1–4 move to object storage + PostgreSQL/PostGIS (schemas `raw`, `core`, `geo`,
`mart`), and layer 5 becomes API responses and vector tiles.

## 6. Published artifact contract (schema version 1)

```jsonc
// catalog.json
{ "schemaVersion": 1, "generatedAt": "...",
  "countries": [{ "code": "RO", "name": "Romania", "geographyEdition": "SIRUTA 2026-S1",
                  "levels": [{ "id": "nuts3", "name": "County", "hasBoundaries": true }, ...],
                  "entitiesPath": "geo/RO/entities.json",
                  "boundaries": { "nuts3": "geo/RO/boundaries-nuts3.geojson",
                                  "lau": "geo/RO/boundaries-lau.geojson" },
                  "boundarySources": { "nuts3": "hdx-ancpi", "lau": "ancpi-uat" } }],   // level → source id
  "sources":  [{ "id": "eurostat", "name": "...", "url": "...", "licence": {...}, "attribution": "..." }],
  "datasets": [{ "id": "...", "title": "...", "category": "demographics", "sourceIds": ["eurostat"],
                 "countryCode": "RO", "geoLevels": ["nuts3"], "temporalResolution": "annual",
                 "periods": ["2014", ...], "indicators": [{ "id": "...", "unit": "persons", "aggregation": "sum", "formula"?: "...", ... }],
                 "status": "published", "version": "20261202-1a2b3c4d", "observationsPath": "datasets/<id>/observations.json",
                 "provenance": { "retrievedAt": "...", "sourceUrls": [...], "sourceUpdatedAt": "..." }, ... }],
  "overlays"?: [{ "id": "earthquakes", "title": "...", "geometry": "point", "sourceIds": ["usgs-comcat"],
                  "period": "1973–2026", "featureCount": 1046, "status": "published", "version": "...",
                  "path": "overlays/earthquakes/features.geojson",
                  "properties": [{ "id": "magnitude", "name": "Magnitude", "kind": "number", "decimals": 1 }, ...],
                  "style": { "sizeBy": "magnitude", "sizeDomain": [2.5, 8] },   // or colorBy + categories, measures
                  "provenance": { ... } }] }                                      // ADR-0013

// datasets/<id>/observations.json   (columnar-ish rows to keep files small)
{ "datasetId": "...", "version": "...", "columns": ["indicator","geo","period","value"],
  "rows": [["population","RO111","2024",555957], ...] }

// overlays/<id>/features.geojson   (RFC 7946; every feature has id, name and only the declared properties)
{ "type": "FeatureCollection", "features": [{ "type": "Feature", "id": "us7000tyw8",
  "properties": { "id": "us7000tyw8", "name": "M 5.3 - ...", "magnitude": 5.3, ... }, "geometry": { ... } }] }
```
The TypeScript and C# models in `domain/` mirror this contract. Changing it requires bumping `schemaVersion`;
adding an optional field that older readers can ignore does not (e.g. `boundarySources`, `formula` (ADR-0012),
`overlays` (ADR-0013)).

## 7. Frontend architecture

```
apps/web/src/app/
├── core/          app shell, layout, navigation, config tokens (singletons)
├── domain/        framework-free TypeScript: models + analytics functions (pure, unit-tested)
├── data-access/   DataSource abstraction, StaticDataSource implementation, stores (signals)
├── shared/ui/     presentational components (map, charts, KPI card, page header…), no data access
├── shared/util/   formatting, color scales, export helpers
└── features/      dashboard, explore, datasets, analytics, admin (lazy-loaded routes)
```
Dependency rules: `features → data-access, shared, domain`; `shared/ui → domain (types only)`;
`data-access → domain`; `domain → nothing`. Features never import each other.

- Lazy-loaded routes per feature (`loadChildren`/`loadComponent`).
- Signals for state, `HttpClient` + RxJS for loading, `toSignal`/`rxResource` bridging.
- `APP_CONFIG` injection token (from `environment.ts`) holds data base URL, basemap style URL, default
  country: no hard-coded country in components.
- Map: MapLibre wrapper `lx-choropleth-map` takes a FeatureCollection, a value map, and a color scale.
  Geometry is uploaded once; recoloring only updates paint expressions. MapLibre 6 loads its web worker
  from `vendor/maplibre/` (copied from `node_modules` by `angular.json`, registered with `setWorkerUrl`);
  without WebGL2 the component shows a notice and the page keeps working through its table view.
- UI kit: Angular Material + CDK (ADR-0010); icons are inline Material Symbols SVGs (`lx-icon`).
- Resources: `Resource.value()` throws in the error state, so derived signals read through `valueOf()`
  (`data-access/resource-value.ts`) and views show `resource.error()` instead of crashing.

## 8. Target architecture (Milestone 2+)

- `platform/src/Locatrix.Api`: ASP.NET Core 10, Minimal APIs grouped per module, built-in OpenAPI +
  Scalar UI, health checks, ProblemDetails.
- `platform/src/Locatrix.Infrastructure`: EF Core 10 + Npgsql + NetTopologySuite (PostGIS), migrations.
- Modular monolith: module folders (`Catalog`, `Geography`, `Observations`, `Ingestion`, `Identity`, `Uploads`)
  with internal services and explicit public interfaces. One deployable, one database, a schema per module.
- Background ingestion: hosted service + persisted job table (Hangfire/Quartz only if needed).
- Vector tiles for UAT boundaries (PMTiles generated in the pipeline, or `ST_AsMVT`).
- Frontend switches `DataSource` to `ApiDataSource`. Feature code doesn't change.
- Docker Compose: `postgis/postgis`, API, web.
