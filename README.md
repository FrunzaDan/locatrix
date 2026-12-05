# Locatrix: Location Intelligence Platform

Locatrix turns official open data into location intelligence: map indicators by county, drill into
municipalities, compare places over time, and correlate indicators. **God's Eye** puts every published
indicator on one zoomable OpenStreetMap-based map, with a dossier of everything known about the selected area. It starts with **Romania**; nothing in
the app hard-codes the country (it comes from configuration and the published catalog).

Every number shown comes from a real, cited source. There are no mock analytics.

| Dataset | Source | Geography | Coverage |
|---|---|---|---|
| Population on 1 January | Eurostat `demo_r_pjanaggr3` | County (NUTS 3) | 2014–2025 |
| GDP total and per inhabitant | Eurostat `nama_10r_3gdp` | County (NUTS 3) | 2010–2024 |
| Registered unemployment (counts, rates, by sex) | ANOFM via data.gov.ro | County | Aug 2018 – Jun 2026 (partial, gaps reported) |
| Population by domicile | INS TEMPO `POP107D` | Municipality (UAT), with derived county/country sums | 2015–2026 |
| Dwellings completed | INS TEMPO `LOC104B` | Municipality (UAT), with INS county/country totals | 2015–2025 |
| Tourist arrivals and overnight stays | INS TEMPO `TUR104E`, `TUR105E` | Municipality (UAT) with tourist accommodation (1,549), with INS county/country totals | 2015–2025 (partial: 2025 locality revisions reported) |
| School population (all levels, kindergarten, pre-university pupils) | INS TEMPO `SCL103D` | Municipality (UAT), with INS county/country totals | 2015–2025 |
| Dwellings completed per 1,000 inhabitants (computed by Locatrix) | `LOC104B` ÷ `POP107D` | Municipality (UAT), county, country | 2015–2025 |
| Overnight stays per 1,000 inhabitants (computed by Locatrix) | `TUR105E` ÷ `POP107D` | Municipality (UAT), county, country | 2015–2025 |
| Geography: 42 counties, 3,181 UATs | INS SIRUTA via data.gov.ro | Reference | edition 2026-S1 |
| Education units (all, with legal personality, private) | Ministry of Education school network via data.gov.ro | Municipality (UAT), with derived county/country sums | school year 2025–2026 |
| Education units per 1,000 inhabitants (computed by Locatrix) | School network ÷ INS TEMPO population by domicile | Municipality (UAT), county, country | school year 2025–2026 |
| Area in protected natural areas, in Natura 2000 sites (computed by Locatrix) | Ministry of Environment protected areas × ANCPI UAT polygons | Municipality (UAT), county, country | layer of 2025-02-06 |
| County boundaries | ANCPI via OCHA HDX (CC BY-IGO) | County | current |
| Municipality boundaries | ANCPI feature service (CC BY 4.0) | Municipality (UAT) | current |

God's Eye map overlays ([ADR-0013](Documentation/ADR/0013-map-overlays.md)):

| Overlay | Source | Content |
|---|---|---|
| Protected natural areas | Ministry of Environment via data.gov.ro (CC BY 4.0) | 1,578 Natura 2000, national, Ramsar and UNESCO sites |
| Weather stations (yearly climate) | ANM daily climate data (CC BY 4.0) | 140 stations; mean, lowest and highest temperature and total precipitation of the last full year, computed by Locatrix |
| Air-quality monitoring stations | ANPM, EU dataflows D and E1a (CC BY 4.0) | 185 stations with their type, the pollutants they measure and 2024 annual means of PM10, PM2.5 and NO2 (computed by Locatrix; only where 90 % of the year was measured, as the EU Directive requires), coloured green / amber / red against today's EU limits and the stricter 2030 ones |
| Earthquakes (magnitude 2.5 and above) | USGS ComCat (U.S. public domain) | 1,046 USGS-authored events since 1973 |

A second indicator can be mapped together with the first (bivariate 3 × 3 colours, God's Eye "Compare with").

## How it works

```
 official sources ──► .NET 10 data pipeline (src/API/)  ──► versioned JSON/GeoJSON ──► Angular 22 SPA (src/UI/)
 Eurostat, INS TEMPO,   download → validate → match to      src/UI/public/data/       reads catalog.json + artifacts
 data.gov.ro, HDX       canonical geo IDs → publish         catalog, geo/, datasets/    through a DataSource abstraction
```

Milestone 1 needs **no running backend**. The pipeline publishes static artifacts and the SPA reads them.
An ASP.NET Core API with PostgreSQL/PostGIS is planned for Milestone 2, when documented triggers are met
(see [ADR-0001](Documentation/ADR/0001-staged-architecture-static-data-pipeline.md)).

## Repository layout

The same layout as the sibling repositories (customer-management-system, imalo-education-webapp,
local-network-discovery); see [ADR-0014](Documentation/ADR/0014-sibling-repository-layout.md).

```
src/
  API/LocatrixApi/          .NET 10 solution (Locatrix.slnx, central package versions)
    Locatrix.Domain/          artifact contract, geo/observation models, build report
    Locatrix.BusinessLogic/   source clients, parsers, geo matching, dataset/overlay builders, pipeline, publisher, Abstractions/
    Locatrix.DataAccess/      download cache (HTTP) and publish folder behind the Abstractions
    Locatrix.Cli/             `build` command (composition root)
    Locatrix.Tests/           xUnit v3 tests, one folder per area
  UI/                       Angular 22 app (standalone, zoneless, signals, Angular Material, MapLibre, ECharts)
    src/app/                  components/, services/, interfaces/, utils/, constants/, testing/
    public/data/              published artifacts (pipeline output; a bundle outside git, fetched by build.sh/run.sh from data-bundle.json)
Documentation/              project overview, domain model, ADRs, research, roadmap
ARCHITECTURE_AND_DESIGN.md  architecture, layers, artifact contract
ai_docs/                    short working notes for AI coding agents (see CLAUDE.md)
data/raw/                   download cache of raw source files (git-ignored)
build.sh, build-test.sh     build everything / build, check and test everything (see below)
run.sh                      start the app
.vscode/                    shared launch/tasks/settings/extensions
```

## Prerequisites

- **Node.js 26** and **npm 12** (verified with Node 26.13.0, npm 12.2.3)
- **.NET SDK 10.0.401** or a later 10.0 feature band (pinned in `global.json`)
- Internet access for the pipeline (downloads from Eurostat, INS, data.gov.ro, HDX) and, optionally, for the basemap

No secrets or API keys are needed: all sources are public.

## Run the app

```bash
./run.sh                  # dev server at http://localhost:4210, opens the browser; Ctrl+C stops it
./run.sh --rebuild-data   # run the pipeline first (reuses the raw cache in data/raw)
./run.sh --refresh-data   # run the pipeline first, downloading every source again
```

The published data in `src/UI/public/data` is enough to run the app; you don't have to run the pipeline first.
If it is missing, `run.sh` builds it before starting (this needs the .NET SDK and, the first time, internet access).
`run.sh` installs the web dependencies when `src/UI/node_modules` is missing. To run the steps by hand:
`cd src/UI && npm ci && npm start`.

## Refresh the data (pipeline)

```bash
# from the repository root
dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build              # uses the raw cache in data/raw when present
dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build --refresh    # download every source again
dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build --only ro-registered-unemployment
```

Options: `--out <dir>` (default `src/UI/public/data`), `--raw <dir>` (default `data/raw`).
A cold run downloads about 18 MB of raw data, about 215 TEMPO queries (one per county and matrix), the 95 MB of UAT polygons,
the 75 MB protected-area GeoPackage and 141 ANM files. A cached run takes about three minutes, most of it the
protected-area share (a full-resolution polygon overlay).
The command exits non-zero if a dataset fails or goes stale.

The pipeline never drops problems silently. Unmatched names, invalid values, missing months and source defects
are written to `build-report.json` and shown on the **Data operations** page.
A dataset whose build fails keeps its previous published version, marked *stale*.

## Test, lint, build

```bash
./build.sh                     # build only: .NET solution and the web app's production build
./build-test.sh                # build, then every check and test below, in order; fails on the first error
./build-test.sh --skip-tests   # same, without the three test steps
./build-test.sh --skip-e2e     # same, without the browser tests
```

`build.sh` restores and builds the .NET solution (warnings are errors), then runs `npm ci` and the
production build of the web app. `build-test.sh` runs `build.sh`, then the .NET format check and tests, the
Prettier check, lint and tests for the web app, and finally the end-to-end suite in a real browser
(Playwright; it downloads Chromium once). Neither runs the data pipeline. The individual commands:

```bash
# .NET
dotnet build src/API/LocatrixApi/Locatrix.slnx
dotnet format src/API/LocatrixApi/Locatrix.slnx --verify-no-changes   # `dotnet format src/API/LocatrixApi/Locatrix.slnx` fixes
dotnet test --solution src/API/LocatrixApi/Locatrix.slnx

# Web
cd src/UI
npm run format:check           # `npm run format` fixes
npm run lint
npm test -- --watch=false      # Vitest via the Angular CLI
npm run build                  # production build into src/UI/dist/locatrix-web (with size budgets)
npm run e2e                    # browser tests against that build; E2E_NETWORK=1 also loads the basemap
```

## Configuration

Environment files: `src/UI/src/environments/environment*.ts`. The development build replaces the default file.

| Key | Meaning | Default |
|---|---|---|
| `dataBaseUrl` | Where the published artifacts are served from | `data` |
| `defaultCountry` | Country code of the catalog entry to show | `RO` |
| `basemapStyleUrl` | MapLibre style URL, or `null` for boundaries only | OpenFreeMap Positron |
| `basemaps` | Basemaps offered in God's Eye (`id`, `label`, `styleUrl`, optional `hint`); the first is the default | OpenFreeMap Positron (Light), Liberty (Detailed, 3D buildings) |

The map falls back to a plain background if the basemap is unreachable. If WebGL2 is unavailable it shows a notice,
and every page still works through its table view.

## Data licences and attribution

Attribution is shown next to every map, chart and export, and listed on **Data operations**.

- Eurostat: reuse allowed with acknowledgement.
- ANOFM and SIRUTA via data.gov.ro: CC BY 4.0.
- County boundaries (ANCPI via OCHA HDX): CC BY-IGO.
- Municipality boundaries (ANCPI): CC BY 4.0. School network (Ministry of Education, data.gov.ro): CC BY 4.0.
- Protected areas (Ministry of Environment), ANM climate data, ANPM air-quality stations and measurements: CC BY 4.0.
- Earthquakes: USGS-authored data is in the U.S. public domain (credit: U.S. Geological Survey). Events whose
  solution comes from the ISC-GEM catalogue (CC BY-SA 3.0) are left out and listed in the build report.
- INS TEMPO: public statistics, reuse (commercial included) with precise attribution ("Source: INS
  (www.insse.ro), TEMPO-Online" plus matrix and year). INS's written reply to the reuse request is still awaited
  (risk R-03, mitigated).
- Basemap: © OpenStreetMap contributors, OpenMapTiles, OpenFreeMap. The OpenStreetMap Foundation's own tile
  server is not used: it has no SLA and may block apps without notice (see Documentation/Research/05-gods-eye.md).

Code dependencies are MIT, Apache-2.0 or BSD-3-Clause (SQLite itself, used to read the GeoPackage, is public domain).
PrimeNG was evaluated and replaced because its Angular 22 releases need a commercial licence key
([ADR-0010](Documentation/ADR/0010-angular-material-instead-of-primeng.md)).

## Known limitations (Milestone 1)

- Municipalities are mapped on **Explore** (County / Municipality switch) and on **God's Eye** (from zoom 8).
- The municipality boundary file is 7.3 MB (1.9 MB gzipped), loaded on first use. 29 ANCPI polygons are
  repaired and 12 do not match their neighbours exactly; both are listed in the build report.
- Per-inhabitant ratios use INS TEMPO population. TEMPO is marked commercial-use allowed (owner's decision,
  2026-12-02); INS's written reply is still awaited ([Documentation/Research/06](Documentation/Research/06-ins-reuse-request.md)).
- Overlays are whole GeoJSON files; protected areas are 1.2 MB gzipped. Earthquakes before 1973 (ISC-GEM) are
  not shown. Air quality: only 54 stations have a PM10 annual mean, 50 PM2.5 and 15 NO2, because the rest
  measured less than 90 % of 2024. Ozone days above 120 µg/m³ are for 2024 alone (the EU check averages three
  years); 19 stations have a count. SO2 (19 stations) and CO (13) are within every limit; no benzene series
  reaches 90 % capture, so none has a mean. Benzo(a)pyrene and metals are not summarised yet.
- Registered unemployment is *partial*. Several months are missing at the source, and 2019-02 to 2019-11
  county rates are rejected because the source repeats the national rate on every county row.
- TEMPO tables leave zeros out. For a municipality INS lists but gives no row for, Locatrix publishes 0 only
  when the county's total equals the sum of the rows given; otherwise no value (reported). Municipalities that a
  matrix does not list (e.g. those without tourist accommodation) have no value.
- TEMPO "population by domicile" differs from Eurostat resident population. This is a methodological
  difference, explained in the dataset notes.
- No authentication, uploads or server-side queries. These are Milestone 2.

## Documentation

- Overview: [project overview and requirements](Documentation/Project_Overview.md)
- Research: [data sources](Documentation/Research/01-data-sources.md),
  [geography](Documentation/Research/02-geography.md), [frontend technology](Documentation/Research/03-frontend-technology.md),
  [backend assessment](Documentation/Research/04-backend-assessment.md)
- Architecture: [architecture and design](ARCHITECTURE_AND_DESIGN.md), [domain model](Documentation/Domain_Model.md),
  [ADRs](Documentation/ADR/README.md)
- Roadmap: [roadmap, risks, next tasks](Documentation/Roadmap/roadmap.md), [history](Documentation/Roadmap/history.md)
