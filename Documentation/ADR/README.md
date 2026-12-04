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
| [0023](0023-uat-ids-from-siruta-code-former-ids.md) | UAT ids built from the SIRUTA code (not the LAU column); former ids kept on the entity (`formerIds`) so old links open their place | Accepted (2026-12-03) |
| [0024](0024-keyboard-and-screen-reader-maps.md) | Keyboard and screen reader use of the maps: canvas as one tab stop, Enter / N / P keys, live region, table alternatives; amended 2026-12-04: one key list, "Map keys" help and `?` | Accepted (2026-12-03) |
| [0025](0025-download-credits.md) | Credits in every download: table first then `#` note rows in CSVs, top-level credit members in JSON/GeoJSON, own licence first, same disclaimer text; amended 2026-12-04: the published observation files, yearly parts and overlay GeoJSON carry the same members (English) | Accepted (2026-12-03) |
| [0026](0026-localisation.md) | Localisation: compile-time `$localize`, one build per language (`/en/`, `/ro/`), XLIFF 2 per area, data served once, root page for `/` and old links, locale formats, map labels per language | Accepted (owner, 2026-12-03) |
| [0027](0027-coverage-gap-flags.md) | Coverage gaps ("none mapped in OpenStreetMap"): the 0 is kept with a catalog flag marked `coverageGap`, carried to named ratios, left out of colour classes and ranks, drawn hatched | Accepted (2026-12-03) |
| [0028](0028-three-indicator-correlation.md) | Correlation (2D) and (3D) tabs sharing `x/y/level`, `z/zperiod` for the third indicator, a written reading (trend, R², ρ, influential places, partial r), echarts-gl from its dist bundle on its own ECharts instance, lazy, WebGL fallback | Accepted (2026-12-03) |
| [0029](0029-catalog-texts-per-language.md) | Catalog texts per language: one translation table (`catalog.texts`, keyed by the English) written by the pipeline from embedded configuration (exact texts and patterns, origin marked), applied when the app loads the catalog; level plurals and counts, categories and featured indicators in the catalog | Accepted (2026-12-03) |
| [0030](0030-values-computed-in-the-browser.md) | Values computed in the browser (now the % change between two periods): published inputs only, a fixed formula, marked "computed" in label, tooltip, reading and CSV (inputs, formula, periods), input flags carried, places left out counted | Accepted (owner, 2026-12-04) |
| [0031](0031-dataset-spec-files.md) | Datasets of a known kind (TEMPO locality matrix, Eurostat regional table, ratio) are JSON spec files in `Countries/<CC>/Specs/<category>/`, one generic builder per `kind`, read strictly and checked at start-up (a bad file stops the build before any download), named period rules, Romanian inline next to the English, a JSON Schema for editors | Accepted (owner, 2026-12-04) |
| [0032](0032-country-packs.md) | Country packs: `ICountryPack` per country (geography loader, aliases, boundary sources, level words, featured, categories, catalog entry, spec and translation folders) in `Countries/<CC>/`; the pipeline loops over the packs and names no country | Accepted (2026-12-04) |
| [0033](0033-artifact-json-schemas.md) | One machine-checked artifact contract: JSON Schemas in `schema/` generated from `Locatrix.Domain` (`locatrix schema`, hand-written parts for rows, credits, GeoJSON), every published file validated in the .NET tests, TypeScript types generated from the schemas and the hand-written interfaces checked against them at compile time | Accepted (2026-12-04) |
| [0034](0034-dependents-freshness-streaming.md) | Builds: `--only` rebuilds the derived datasets that read the ids (transitively; `--no-dependents`), boundaries kept when code, geography and source files hash the same, `build --changed[=strict]` from the sources' own dates (CKAN, Eurostat, TEMPO, Last-Modified; unknown rebuilds unless strict) recorded in the build report only, streaming raw store with an idle timeout; amended 2026-12-04: `changelog.json` (added/changed/removed per build, seeded from the version dates), "Last changed"/"Last checked" and the dashboard's "Recently changed" | Accepted (2026-12-04) |
| [0035](0035-development-regions-nuts2.md) | Development regions (NUTS 2) as a third boundary level: entities from the counties' NUTS codes, polygons dissolved from the simplified county coverage (no new source), Eurostat specs with per-indicator `filters` and `allowNegative`; the app keeps the two finest levels as the drill-down pair and maps coarser levels where a dataset has values | Accepted (2026-12-04) |
| [0036](0036-osm-counts-and-distance.md) | OpenStreetMap counts as `osm-count` spec files (tags declared, nested elements merged on request), facility point layers, and the population-weighted straight-line distance from the census grid to the nearest hospital and pharmacy (not travel time; ODbL) | Accepted (2026-12-04) |
| [0037](0037-place-files.md) | Place files: `places/<CC>/<level>/<id>.json` per place with every dataset's series, each indicator's latest value with rank (direction, gaps out, ties share), percentile, population-band rank, country value and peers' mean, neighbours and missing datasets; a pipeline step that is a dependent of every dataset (amends ADR-0009) | Accepted (2026-12-04; 449 MB, committed with the data) |

Template: Context → Options → Decision → Consequences.
