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
| Geography: 42 counties, 3,181 UATs | INS SIRUTA via data.gov.ro | Reference | edition 2026-S1 |
| Education units (all, with legal personality, private) | Ministry of Education school network via data.gov.ro | Municipality (UAT), with derived county/country sums | school year 2025–2026 |
| County boundaries | ANCPI via OCHA HDX (CC BY-IGO) | County | current |
| Municipality boundaries | ANCPI feature service (CC BY 4.0) | Municipality (UAT) | current |

## How it works

```
 official sources ──► .NET 10 data pipeline (platform/) ──► versioned JSON/GeoJSON ──► Angular 22 SPA (apps/web/)
 Eurostat, INS TEMPO,   download → validate → match to      apps/web/public/data/       reads catalog.json + artifacts
 data.gov.ro, HDX       canonical geo IDs → publish         catalog, geo/, datasets/    through a DataSource abstraction
```

Milestone 1 needs **no running backend**. The pipeline publishes static artifacts and the SPA reads them.
An ASP.NET Core API with PostgreSQL/PostGIS is planned for Milestone 2, when documented triggers are met
(see [ADR-0001](docs/architecture/adr/0001-staged-architecture-static-data-pipeline.md)).

## Repository layout

```
apps/web/                 Angular 22 app (standalone, zoneless, signals, Angular Material, MapLibre, ECharts)
  public/data/            published artifacts (output of the pipeline, committed so the app runs out of the box)
platform/                 .NET 10 solution (Locatrix.slnx)
  src/Locatrix.Domain     artifact contract, geo/observation models, build report
  src/Locatrix.Ingestion  source clients, parsers, geo matching, dataset builders, publisher
  src/Locatrix.Cli        `build` command
  tests/                  xUnit v3 tests
data/raw/                 download cache of raw source files (git-ignored)
docs/                     research, architecture, ADRs, roadmap
ai_docs/                  short working notes for AI coding agents (see CLAUDE.md)
build.sh, run.sh          build and check everything / start the app (see below)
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

The published data in `apps/web/public/data` is enough to run the app; you don't have to run the pipeline first.
If it is missing, `run.sh` builds it before starting (this needs the .NET SDK and, the first time, internet access).
`run.sh` installs the web dependencies when `apps/web/node_modules` is missing. To run the steps by hand:
`cd apps/web && npm ci && npm start`.

## Refresh the data (pipeline)

```bash
# from the repository root
dotnet run --project platform/src/Locatrix.Cli -- build              # uses the raw cache in data/raw when present
dotnet run --project platform/src/Locatrix.Cli -- build --refresh    # download every source again
dotnet run --project platform/src/Locatrix.Cli -- build --only ro-registered-unemployment
```

Options: `--out <dir>` (default `apps/web/public/data`), `--raw <dir>` (default `data/raw`).
A cold run downloads about 18 MB of raw data plus about 40 TEMPO queries (one per county). A cached run takes a few seconds.
The command exits non-zero if a dataset fails or goes stale.

The pipeline never drops problems silently. Unmatched names, invalid values, missing months and source defects
are written to `build-report.json` and shown on the **Data operations** page.
A dataset whose build fails keeps its previous published version, marked *stale*.

## Test, lint, build

```bash
./build.sh                # everything below, in order; fails on the first error
./build.sh --skip-tests   # same, without the two test steps
```

`build.sh` restores, builds (warnings are errors), format-checks and tests the .NET solution, then runs
`npm ci`, the Prettier check, lint, the production build and the tests for the web app.
It does not run the data pipeline. The individual commands:

```bash
# .NET
dotnet build platform/Locatrix.slnx
dotnet format platform/Locatrix.slnx --verify-no-changes   # `dotnet format platform/Locatrix.slnx` fixes
dotnet test --solution platform/Locatrix.slnx

# Web
cd apps/web
npm run format:check           # `npm run format` fixes
npm run lint
npm test -- --watch=false      # Vitest via the Angular CLI
npm run build                  # production build into apps/web/dist/locatrix-web (with size budgets)
```

## Configuration

Environment files: `apps/web/src/environments/environment*.ts`. The development build replaces the default file.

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
- INS TEMPO: reuse with source attribution. **Commercial terms are not formally confirmed** (risk R-03 in the
  roadmap); it is marked "unconfirmed" in the app.
- Basemap: © OpenStreetMap contributors, OpenMapTiles, OpenFreeMap. The OpenStreetMap Foundation's own tile
  server is not used: it has no SLA and may block apps without notice (see docs/research/05-gods-eye.md).

Code dependencies are MIT, Apache-2.0 or BSD-3-Clause.
PrimeNG was evaluated and replaced because its Angular 22 releases need a commercial licence key
([ADR-0010](docs/architecture/adr/0010-angular-material-instead-of-primeng.md)).

## Known limitations (Milestone 1)

- Municipalities are mapped on **God's Eye** only (from zoom 8). The Explore map still draws counties and shows
  municipality data in its table.
- The municipality boundary file is 7.3 MB (1.9 MB gzipped), loaded on first use. 29 ANCPI polygons are
  repaired and 12 do not match their neighbours exactly; both are listed in the build report.
- Education units are counts, not rates per 1,000 residents; derived ratios with both sources cited come later.
- Registered unemployment is *partial*. Several months are missing at the source, and 2019-02 to 2019-11
  county rates are rejected because the source repeats the national rate on every county row.
- TEMPO "population by domicile" differs from Eurostat resident population. This is a methodological
  difference, explained in the dataset notes.
- No authentication, uploads or server-side queries. These are Milestone 2.

## Documentation

- Research: [product requirements](docs/research/00-product-requirements.md), [data sources](docs/research/01-data-sources.md),
  [geography](docs/research/02-geography.md), [frontend technology](docs/research/03-frontend-technology.md),
  [backend assessment](docs/research/04-backend-assessment.md)
- Architecture: [architecture](docs/architecture/architecture.md), [domain model](docs/architecture/domain-model.md),
  [ADRs](docs/architecture/adr/README.md)
- Roadmap: [roadmap, risks, next tasks](docs/roadmap/roadmap.md), [Milestone 1 plan](docs/roadmap/milestone-1-plan.md)
