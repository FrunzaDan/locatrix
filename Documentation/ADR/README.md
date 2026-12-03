# Architecture Decision Records

| ADR | Title | Status |
|---|---|---|
| [0001](0001-staged-architecture-static-data-pipeline.md) | Staged architecture: .NET data pipeline + static artifacts first, API + PostGIS later | Accepted |
| [0002](0002-dotnet-for-data-processing.md) | .NET 10 for data processing (no Python) | Accepted |
| [0003](0003-canonical-geographic-identifiers.md) | Canonical geographic identifiers (NUTS / LAU / SIRUTA crosswalk) | Accepted |
| [0004](0004-boundary-data-source.md) | ANCPI-derived boundaries; GISCO not used in production | Accepted |
| [0005](0005-ui-component-library-primeng.md) | PrimeNG as UI component library | Superseded by 0010 |
| [0006](0006-maplibre-for-maps.md) | MapLibre GL JS for maps, OpenFreeMap basemap | Accepted |
| [0007](0007-echarts-for-charts.md) | Apache ECharts for charts | Accepted |
| [0008](0008-signals-no-ngrx.md) | Angular Signals + RxJS, no NgRx | Accepted |
| [0009](0009-published-artifact-contract.md) | Versioned published artifact contract | Accepted |
| [0010](0010-angular-material-instead-of-primeng.md) | Angular Material + CDK instead of PrimeNG (licensing) | Accepted |
| [0011](0011-uat-boundaries-from-ancpi-feature-service.md) | Municipality (UAT) boundaries from the ANCPI feature service, simplified as a coverage | Accepted |
| [0012](0012-derived-datasets.md) | Derived datasets (ratios) computed from published datasets | Accepted |
| [0013](0013-map-overlays.md) | Map overlays (stations, events, areas) as a second artifact type | Accepted |
| [0014](0014-sibling-repository-layout.md) | Repository layout and layering of the sibling repositories | Accepted |
| [0015](0015-better-or-worse-colours.md) | Map colours say better or worse than the national value | Accepted |
| [0016](0016-vector-tiles-pmtiles.md) | Vector tiles as PMTiles archives, written by the .NET pipeline | Accepted |
| [0017](0017-filegdb-reader-risk-zones.md) | Read the IGSU natural risk zones (Esri FileGDB) with a minimal .NET reader | Accepted (owner, 2026-12-02) |
| [0018](0018-openstreetmap-odbl-artifacts.md) | OpenStreetMap data as a separate ODbL artifact (own PBF reader, artifact `licence`) | Accepted (owner, 2026-12-02) |
| [0019](0019-self-hosted-basemap.md) | Self-hosted basemap (Protomaps extract in .NET), host set by configuration | Accepted (owner, 2026-12-02) |
| [0020](0020-publishing-aggregates-of-personal-records.md) | Publishing aggregates of personal records (totals only, 10-candidate threshold, secondary suppression) | Accepted (owner, 2026-12-03) |
| [0021](0021-local-budget-execution.md) | Local budget execution: per-year layouts, CC BY / OGL editions, ROL→RON, line ids, UAT vs county council, cited renames | Accepted (owner, 2026-12-03) |
| [0022](0022-population-grid-per-uat.md) | Census population grid per municipality and as a map layer: EPSG:3035 in .NET, border cells shared by area, EU density thresholds only, ordered (neutral) classes | Accepted (2026-12-03) |

Template: Context → Options → Decision → Consequences.
