# Locatrix: Location Intelligence Platform

Locatrix turns official open data into location intelligence: map indicators by region, county and municipality,
compare places over time, correlate indicators, and explore everything on one map (**God's Eye**). It starts with
**Romania**; nothing in the app hard-codes the country (it comes from configuration and the published catalog).
It is for analysts (business, public sector, NGOs), journalists and researchers.

Every number shown comes from a real, cited source through the pipeline. There are no mock analytics. The datasets,
overlays and sources with their licences are listed in the app (Datasets, About → Sources) and in the published
`catalog.json`.

## How it works

```
 official sources ──► .NET 10 data pipeline (src/API/) ──► versioned JSON/GeoJSON/PMTiles ──► Angular 22 SPA (src/UI/)
                      download → match to canonical          src/UI/public/data/                reads the catalog and
                      geo ids → validate → publish           (a bundle outside git)             artifacts statically
```

Milestone 1 needs **no running backend** (ADR-0001). An ASP.NET Core API with PostgreSQL/PostGIS is planned for
Milestone 2, when documented triggers are met. Architecture: [ARCHITECTURE_AND_DESIGN.md](ARCHITECTURE_AND_DESIGN.md).

## Repository layout

Same layout as the owner's sibling repositories ([ADR-0014](Documentation/ADR/0014-sibling-repository-layout.md)).

```
src/
  API/LocatrixApi/          .NET 10 solution (Locatrix.slnx, central package versions)
    Locatrix.Domain/          artifact contract, geo/observation models, build report
    Locatrix.BusinessLogic/   Core/, Sources/<Provider>/, Products/, Countries/RO/; a README per module
    Locatrix.DataAccess/      download cache (HTTP) and publish folder behind the abstractions
    Locatrix.Cli/             `build`, `schema`, `basemap` commands (composition root)
    Locatrix.Tests/           xUnit v3 tests, mirroring the tree
  UI/                       Angular 22 app (standalone, zoneless, signals, Angular Material, MapLibre, ECharts)
    src/app/                  core/, shared/, features/<page>/, shell/, interfaces/, testing/ (ADR-0062)
    public/data/              published artifacts (a bundle outside git, pinned by data-bundle.json)
schema/                     JSON Schemas of the artifacts (generated)
Documentation/              ADR/, Research/, Roadmap/, Hosting.md
ai_docs/                    short working notes (start at ai_docs/index.md)
tools/                      agents/ (wave scripts), data/ (data bundle), host/ (host checker and samples)
data/raw/                   download cache of raw source files (git-ignored)
build.sh, build-test.sh, run.sh, global.json
```

## Build and run

Needs Node.js 26 with npm 12 and the .NET SDK 10.0.401 or a later 10.0 feature band (`global.json`). No secrets or API
keys: every source is public. Internet access is needed for the pipeline and, optionally, the basemap.

```bash
./run.sh                    # dev server at http://localhost:4210/en/ (--lang ro|all, --rebuild-data, --refresh-data, --fetch-basemap)
./build.sh                  # .NET solution (warnings are errors) and the web app's production build
./build-test.sh             # build, then every check and test; --skip-e2e, --skip-tests, --full (every browser test)
dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build [--refresh] [--only <id>]   # the data pipeline
```

`build.sh` and `run.sh` fetch the published data bundle when `src/UI/public/data` is missing (`tools/data/README.md`).
Every option and the individual commands: [ai_docs/build-and-run.md](ai_docs/build-and-run.md). Hosting:
[Documentation/Hosting.md](Documentation/Hosting.md).

The pipeline never drops problems silently: unmatched names, invalid values, gaps and source defects go to
`build-report.json`, shown on the **Data operations** page. A dataset whose build fails keeps its previous version,
marked *stale*; the command exits non-zero.

## Data licences and attribution

Attribution is shown next to every map, chart and export; every source with its licence, commercial-use status and
attribution is listed on About → Sources and in the catalog. The main terms:

- Eurostat: reuse allowed with acknowledgement.
- INS (TEMPO-Online, SIRUTA): public statistics, reuse (commercial included) with precise attribution ("Source: INS
  (www.insse.ro), TEMPO-Online" plus matrix and year) and the data unaltered (Documentation/Research, INS reuse note).
- data.gov.ro packages: CC BY 4.0 or OGL-ROU-1.0, as each package states (ANOFM, ONRC, exams: OGL-ROU-1.0).
  ANCPI municipality boundaries, Ministry of Environment, ANM, ANPM, EMSC: CC BY 4.0. County boundaries (ANCPI via
  OCHA HDX): CC BY-IGO. NASA FIRMS, Wikidata: CC0.
- OpenStreetMap data: ODbL (© OpenStreetMap contributors).
- Parliament (cdep.ro, senat.ro): reproduction with the source named, reused as public information.
- USGS earthquakes: U.S. public domain (credit: U.S. Geological Survey); events from the ISC-GEM catalogue
  (CC BY-SA 3.0) are left out and listed in the build report.
- Sources that state no licence (some GTFS feeds, AEP turnout, MDLPA budgets) are used with "licence not stated"
  recorded; Romanian public-institution data adds "public information, reusable with credit (Law 179/2022)".
- Basemap: "Protomaps · © OpenStreetMap contributors" for the self-hosted archive (ADR-0019); fallback © OpenStreetMap
  contributors, OpenMapTiles, OpenFreeMap. The OpenStreetMap Foundation's tile server is not used.

Code dependencies are MIT, Apache-2.0 or BSD-3-Clause (SQLite, used to read GeoPackages, is public domain). PrimeNG was
replaced because its Angular 22 releases need a commercial licence key
([ADR-0010](Documentation/ADR/0010-angular-material-instead-of-primeng.md)).

## Documentation

- Working notes: [ai_docs/index.md](ai_docs/index.md); current state and known issues: [ai_docs/status.md](ai_docs/status.md)
- Architecture: [ARCHITECTURE_AND_DESIGN.md](ARCHITECTURE_AND_DESIGN.md), [ADRs](Documentation/ADR/README.md),
  [research](Documentation/Research/)
- Open work and owner decisions: [roadmap](Documentation/Roadmap/roadmap.md); done work:
  [history](Documentation/Roadmap/history.md)
