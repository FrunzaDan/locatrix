# Milestone 1: Implementation Plan

## API decision
No runtime API in Milestone 1 (ADR-0001). A .NET 10 **pipeline** is required because TEMPO can't be
reached from browsers and source data needs deterministic cleaning, matching, and provenance.
Limitations of this choice and the triggers for adding the API: [04-backend-assessment.md](../Research/04-backend-assessment.md).

## Work breakdown

### Pipeline (`src/API/LocatrixApi/`)
1. Solution `Locatrix.slnx`: Domain, Ingestion, Cli, Ingestion.Tests.
2. RawStore: HTTP download with on-disk cache (`data/raw`), SHA-256, retrieval index.
3. Geography: SIRUTA parser → entities (country, nuts3, lau) + crosswalk; name normalizer; GeoMatcher with alias table.
4. Boundaries: HDX COD-AB adm2 → match to NUTS3 → simplify (NetTopologySuite) → `boundaries-nuts3.geojson`.
5. Dataset builders:
   - `ro-population-nuts3` (Eurostat `demo_r_pjanaggr3`, JSON-stat)
   - `ro-gdp-nuts3` (Eurostat `nama_10r_3gdp`, EUR_HAB + MIO_EUR)
   - `ro-registered-unemployment` (ANOFM monthly CSV via CKAN discovery)
   - `ro-population-uat` (INS TEMPO `POP107D`, UAT + derived county sums)
6. Publisher: `catalog.json`, `entities.json`, observations, `build-report.json` into `src/UI/public/data`.
7. Tests: name normalization, number parsing, JSON-stat decoding, ANOFM CSV parsing, SIRUTA parsing.

### Web (`src/UI`)
1. `ng new` (Angular 22, standalone, strict, SCSS, routing), Angular Material (M3 theme), MapLibre, ECharts (UI library: ADR-0010).
2. Core shell: responsive sidebar layout, top bar, navigation, `APP_CONFIG`.
3. Domain models + analytics functions (unit tested).
4. Data access: `DataSource` abstraction + `StaticDataSource`, stores with signals.
5. Shared UI: page header, KPI card, choropleth map, line chart, scatter chart, empty/error states, attribution.
6. Features: dashboard, explore, datasets (list + detail), analytics (compare, correlation), admin (build report).
7. Export: CSV + GeoJSON.

### Verification
`dotnet build`, `dotnet test`, pipeline run, `npm ci`, `ng lint`, `ng test`, `ng build`, smoke run of `ng serve`.
