# Architecture Decision Records

Format: Status, Context, Decision, Consequences; later changes as dated amendments. ADRs are never renumbered or
deleted (ids are cited in code). Paths in ADRs before ADR-0059 (2026-12-06) name the old folders; the current place of
each module is in `ai_docs/modules.md`. There is no ADR-0067.

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-staged-architecture-static-data-pipeline.md) | Static data pipeline first; API + PostGIS at explicit triggers | Accepted |
| [0002](0002-dotnet-for-data-processing.md) | .NET 10 for data processing, no Python | Accepted |
| [0003](0003-canonical-geographic-identifiers.md) | Canonical geographic ids (NUTS / LAU / SIRUTA crosswalk) | Accepted |
| [0004](0004-boundary-data-source.md) | ANCPI-derived boundaries; GISCO never published | Accepted |
| [0005](0005-ui-component-library-primeng.md) | PrimeNG as UI library | Superseded by 0010 |
| [0006](0006-maplibre-for-maps.md) | MapLibre GL JS for maps | Accepted |
| [0007](0007-echarts-for-charts.md) | Apache ECharts for charts | Accepted |
| [0008](0008-signals-no-ngrx.md) | Angular Signals + RxJS, no NgRx | Accepted |
| [0009](0009-published-artifact-contract.md) | Versioned published artifact contract (flags, yearly parts, credits) | Accepted |
| [0010](0010-angular-material-instead-of-primeng.md) | Angular Material + CDK instead of PrimeNG (licensing) | Accepted |
| [0011](0011-uat-boundaries-from-ancpi-feature-service.md) | UAT boundaries from the ANCPI feature service, simplified as a coverage | Accepted |
| [0012](0012-derived-datasets.md) | Derived datasets (ratios) from published datasets | Accepted |
| [0013](0013-map-overlays.md) | Map overlays as a second artifact type | Accepted |
| [0014](0014-sibling-repository-layout.md) | Repository layout shared with the sibling repositories | Accepted |
| [0015](0015-better-or-worse-colours.md) | Map colours say better or worse than a reference | Accepted |
| [0016](0016-vector-tiles-pmtiles.md) | Vector tiles as PMTiles, written in .NET | Accepted |
| [0017](0017-filegdb-reader-risk-zones.md) | Own minimal FileGDB reader for the IGSU risk zones | Accepted |
| [0018](0018-openstreetmap-odbl-artifacts.md) | OpenStreetMap data as separate ODbL artifacts | Accepted |
| [0019](0019-self-hosted-basemap.md) | Self-hosted basemap (Protomaps extract), host by configuration | Accepted |
| [0020](0020-publishing-aggregates-of-personal-records.md) | Aggregates of personal records: totals only, minimum 10, secondary suppression | Accepted |
| [0021](0021-local-budget-execution.md) | Local budget execution: layouts per year, ROL→RON, cited renames | Accepted |
| [0022](0022-population-grid-per-uat.md) | Census population grid per UAT (EPSG:3035, cells shared by area) | Accepted |
| [0023](0023-uat-ids-from-siruta-code-former-ids.md) | UAT ids from the SIRUTA code; `formerIds` keep old links | Accepted |
| [0024](0024-keyboard-and-screen-reader-maps.md) | Keyboard and screen reader use of the maps | Accepted |
| [0025](0025-download-credits.md) | Credits in every download and published file | Accepted |
| [0026](0026-localisation.md) | Localisation: compile-time `$localize`, one build per language, data once | Accepted |
| [0027](0027-coverage-gap-flags.md) | Coverage-gap flags ("none mapped") kept out of classes and ranks | Accepted |
| [0028](0028-three-indicator-correlation.md) | Correlation 2D/3D tabs, written reading, echarts-gl | Accepted |
| [0029](0029-catalog-texts-per-language.md) | Catalog texts per language in one translation table | Accepted |
| [0030](0030-values-computed-in-the-browser.md) | Values computed in the browser, always marked "computed" | Accepted |
| [0031](0031-dataset-spec-files.md) | Datasets of a known kind as JSON spec files, checked at start-up | Accepted |
| [0032](0032-country-packs.md) | Country packs (`ICountryPack`); generic code names no country | Accepted |
| [0033](0033-artifact-json-schemas.md) | JSON Schemas generated from Locatrix.Domain, every file validated | Accepted |
| [0034](0034-dependents-freshness-streaming.md) | Dependents, `build --changed`, streaming raw store, changelog | Accepted |
| [0035](0035-development-regions-nuts2.md) | Development regions (NUTS 2) dissolved from counties | Accepted |
| [0036](0036-osm-counts-and-distance.md) | `osm-count` specs, facility layers, straight-line distance to care | Accepted |
| [0037](0037-place-files.md) | One place file per place with series and ranks | Accepted |
| [0038](0038-step-fingerprints-and-flood-cache.md) | Step fingerprints keep unchanged steps; flood analysis cached | Accepted |
| [0039](0039-data-bundle.md) | Data bundle outside git (release asset + pointer) | Accepted |
| [0040](0040-dark-mode.md) | Dark mode via `color-scheme` and themed palette | Accepted |
| [0041](0041-indicator-kind-observed-modelled.md) | Indicator kind: observed or modelled, scenarios | Accepted |
| [0042](0042-two-source-checks.md) | Two-source checks, never shown as values | Accepted |
| [0043](0043-scenes-as-content.md) | God's Eye scenes as country content | Accepted |
| [0044](0044-catalog-split.md) | Catalog split: core, texts per language, details on demand | Accepted |
| [0045](0045-point-counts-and-overlay-kinds.md) | Point counts per place, overlays by year, line overlays | Accepted |
| [0046](0046-public-money-and-name-matching.md) | Public money bases (`moneyBasis`); one name/CUI matcher | Proposed |
| [0047](0047-category-hierarchy.md) | Category hierarchy and aliases | Proposed |
| [0048](0048-sensitive-indicators.md) | Sensitive indicators, category values, parts of a whole | Proposed |
| [0049](0049-large-source-files.md) | Large source files streamed, reduced once, cached | Accepted |
| [0050](0050-live-layers-in-a-static-site.md) | Live layers in a static site (browser-direct only) | Proposed |
| [0051](0051-scheduled-movement-from-timetables.md) | Scheduled movement from published timetables | Proposed |
| [0052](0052-webcam-discovery.md) | Webcam discovery and health check (design only) | Proposed |
| [0053](0053-proxy-trigger-for-live-sources.md) | A proxy for live sources as an M2 trigger | Proposed |
| [0054](0054-static-gtfs-per-uat.md) | Static GTFS as a spec kind, counted per UAT | Proposed |
| [0055](0055-declared-checks-in-spec-files.md) | Declared checks in spec files | Proposed |
| [0056](0056-sources-links-and-collapsible-navigation.md) | A source and a link onward on every value; collapsible sidebar | Proposed |
| [0057](0057-indicator-concepts-and-cited-references.md) | Indicator concepts and cited reference values | Proposed |
| [0058](0058-links-found-by-the-build.md) | Links between indicators found by the build | Proposed |
| [0059](0059-pipeline-modules-and-vertical-slices.md) | Pipeline modules as vertical slices, country-neutral Core | Accepted |
| [0060](0060-spec-kind-registry-and-sources-as-data.md) | Spec-kind registry; sources as data files | Accepted |
| [0061](0061-generic-table-and-points-kinds.md) | Generic `table` and `points` spec kinds | Accepted |
| [0062](0062-web-feature-folders-and-boundaries.md) | Web feature folders and import boundaries (ESLint) | Accepted |
| [0063](0063-artifact-contract-v4.md) | Artifact contract v4 | Accepted |
| [0064](0064-data-partitioning-measured.md) | Data partitioning measured, not adopted | Accepted |
| [0065](0065-contract-v4-amended-before-release.md) | Contract v4 amended before release | Proposed |
| [0066](0066-twins-places-that-started-alike.md) | Twins: places that started alike | Proposed |
| [0068](0068-netcdf-reader-anm-climate-grids.md) | ANM climate grids (NetCDF-4) via PureHDF, per UAT | Accepted |
| [0069](0069-corine-land-cover-per-uat.md) | CORINE Land Cover shares per UAT | Proposed |
| [0070](0070-additive-optional-members-within-a-contract-version.md) | Additive optional members within a contract version | Accepted |
| [0071](0071-build-speed-cache-keys-keep-and-comment-insensitive-hashes.md) | Build speed: cache keys, `--keep`, comment-insensitive hashes | Proposed |
| [0072](0072-tiered-e2e-gate.md) | Tiered e2e gate: smoke + affected, full before release | Proposed |
| [0073](0073-gods-eye-console.md) | God's Eye as a console | Proposed |
| [0074](0074-gods-eye-time-transit-follow.md) | God's Eye time, transit, following a vehicle | Proposed |
| [0075](0075-gods-eye-area-pins-analyst.md) | God's Eye area report, pins, analyst questions | Proposed |
| [0076](0076-road-lines-and-registers-counted-per-place.md) | Road lines and register lists counted per place | Proposed |
| [0077](0077-business-registers-counted-per-place.md) | Business registers counted per place | Proposed |
| [0078](0078-place-page-tabs-and-overview.md) | Place page tabs with an Overview first | Proposed |
| [0079](0079-ux-waves-3-to-5-joined-up-pages.md) | UX waves 3–5: joined-up pages | Proposed |
| [0080](0080-ux-waves-6-7-context-explore-share.md) | UX waves 6–7: context, swipe maps, sharing | Proposed |
| [0081](0081-no-sideways-scroll-and-labels-where-room-allows.md) | No sideways scroll, names never squeezed, chart labels where room allows | Proposed |
| [0082](0082-icons-everywhere-in-two-tables.md) | Icons beside words everywhere, in two tables | Proposed |
| [0083](0083-records-behind-counts.md) | The records behind a count, one click away | Proposed |
| [0084](0084-every-value-has-details.md) | Every value opens its details, its source table and, for counts, which ones | Proposed |
| [0085](0085-publishers-logos.md) | Publishers' logos beside their sources, a dark plate for white ones | Proposed |
| [0086](0086-clusters-are-neighbours-alike.md) | Clusters: are neighbouring places alike? | Proposed |
| [0087](0087-stand-outs-for-size-and-wealth.md) | Stand-outs: places far from what their size and wealth predict | Proposed |
| [0088](0088-links-tested-on-changes.md) | Links tested on changes | Proposed |
| [0089](0089-rates-for-money-and-harm.md) | Rates for public money, harm and the mayor's continuity | Proposed |
| [0090](0090-relations-any-indicator-against-all.md) | Relations: any indicator against every other, and several at once | Proposed |
| [0091](0091-evidence-ladder.md) | The evidence ladder: how sure is a pattern? | Proposed |
| [0092](0092-computed-axes.md) | Computed axes: a difference, a ratio or a share of two indicators | Proposed |
