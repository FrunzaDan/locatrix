# Architecture Decision Records

Format: Status and Decision, amendments folded into the current rule. Ids are never reused (code cites them). Only
decisions that hold a standing rule written nowhere else keep a file; for the others this table is the record, and
the detail lives in `ai_docs/` or the module READMEs. There is no ADR-0067.

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-staged-architecture-static-data-pipeline.md) | Static data pipeline first; API + PostGIS at explicit triggers | Accepted |
| 0002 | .NET 10 for data processing, no Python | Accepted |
| [0003](0003-canonical-geographic-identifiers.md) | Canonical geographic ids (NUTS / LAU / SIRUTA crosswalk) | Accepted |
| 0004 | ANCPI-derived boundaries (counties via HDX COD-AB); GISCO is non-commercial: QA only, never published | Accepted |
| 0005 | PrimeNG as UI library | Superseded by 0010 |
| 0006 | MapLibre GL JS for maps (basemap: ADR-0019) | Accepted |
| 0007 | Apache ECharts, tree-shaken; option objects built in small typed factory functions | Accepted |
| 0008 | Angular Signals + RxJS, no NgRx (`@ngrx/signals` first candidate if M2 needs shared mutable state) | Accepted |
| 0009 | Versioned artifact contract: version = date + content hash; source flags in the source's words; one series per indicator and period, files over 96 KiB split per year behind a hash-checked manifest (contract 5, ADR-0094) | Accepted |
| 0010 | Angular Material + CDK; never PrimeNG (PrimeUI licence key / commercial terms) | Accepted |
| 0011 | UAT boundaries from the ANCPI feature service: repaired, merged, simplified as one coverage; >1 % missing fails the step | Accepted |
| [0012](0012-derived-datasets.md) | Derived datasets (ratios) from published datasets | Accepted |
| [0013](0013-map-overlays.md) | Map overlays as a second artifact type | Accepted |
| 0014 | Repository layout shared with the sibling repositories | Accepted |
| [0015](0015-better-or-worse-colours.md) | Map colours say better or worse than a reference; red only where a direction or cited limit says worse | Accepted |
| 0016 | Vector tiles as PMTiles from our own .NET MVT/PMTiles writer; hosts must answer Range with 206 and not re-compress | Accepted |
| 0017 | Own minimal FileGDB reader for the IGSU risk zones; anything outside its scope is an error, layers stay stale | Accepted |
| [0018](0018-openstreetmap-odbl-artifacts.md) | OpenStreetMap data as separate ODbL artifacts | Accepted |
| [0019](0019-self-hosted-basemap.md) | Self-hosted basemap (Protomaps extract), host by configuration | Accepted |
| [0020](0020-publishing-aggregates-of-personal-records.md) | Aggregates of personal records: totals only, minimum 10, secondary suppression (applies to every per-person source) | Accepted |
| [0021](0021-local-budget-execution.md) | Local budget execution: layouts per year, ROL→RON, cited renames | Accepted |
| 0022 | Census 1 km grid per UAT (EPSG:3035 in .NET, border cells shared by area; grid population per UAT not published) | Accepted |
| 0023 | UAT ids from the SIRUTA code, never the LAU column; `formerIds` keep old links (rule now in ADR-0003) | Accepted |
| 0024 | Keyboard and screen reader use of the maps | Accepted |
| [0025](0025-download-credits.md) | Credits in every download and published file | Accepted |
| [0026](0026-localisation.md) | Localisation: compile-time `$localize`, one build per language, data once | Accepted |
| [0027](0027-coverage-gap-flags.md) | Coverage-gap flags ("none mapped") kept out of classes and ranks | Accepted |
| 0028 | Correlation 2D/3D tabs, written reading, echarts-gl | Accepted |
| [0029](0029-catalog-texts-per-language.md) | Catalog texts per language in one translation table | Accepted |
| [0030](0030-values-computed-in-the-browser.md) | Values computed in the browser, always marked "computed" | Accepted |
| 0031 | Datasets of a known kind as JSON spec files, checked at start-up | Accepted |
| 0032 | Country packs (`ICountryPack`); generic code names no country | Accepted |
| 0033 | JSON Schemas generated from Locatrix.Domain, every file validated | Accepted |
| 0034 | Dependents, `build --changed`, streaming raw store, changelog; the dates of the checks in `build-freshness.json` too (ADR-0094); since 2026-12-21 a step `--changed` runs downloads a file only when the server no longer has the cached one, and a step that runs for its code alone reads the cache | Accepted |
| 0035 | Development regions (NUTS 2) dissolved from counties; region values from Eurostat, never summed from counties | Accepted |
| 0036 | `osm-count` spec kind, facility layers; distance to care is straight-line, never called travel time | Accepted |
| 0037 | One place file per place with series and ranks; the datasets' credits list is shared per country (ADR-0094) | Accepted |
| 0038 | Step fingerprints (code, inputs, sources, published files' SHA-256) keep unchanged steps; flood analysis cached | Accepted |
| 0039 | Data bundle outside git (release asset + pointer); since 2026-12-21 packed with zstd (`.tar.zst`), older `.tar.gz` pointers still read | Accepted |
| 0040 | Dark mode via `color-scheme` and themed palette | Accepted |
| 0041 | Indicator kind observed or modelled (scenario required); modelled never ranked against observed; a model band is never a confidence interval | Accepted |
| 0042 | Two-source checks: disagreements reported as source problems, never values or ranks | Accepted |
| 0043 | God's Eye scenes as country content; a scene with a bad id is left out and reported | Accepted |
| 0044 | Catalog split: core, texts per language, details on demand | Accepted |
| 0045 | `point-count` spec kind (zero rule none-recorded / coverage-gap), overlays by year, line overlays | Accepted |
| [0046](0046-public-money-and-name-matching.md) | Public money bases (`moneyBasis`); one name/CUI matcher | Accepted |
| 0047 | Category hierarchy (one parent level) and aliases so old `?category=` links keep working | Accepted |
| [0048](0048-sensitive-indicators.md) | Sensitive indicators, category values, parts of a whole | Accepted |
| 0049 | Source files over 64 MB read only by streaming (`RawFile.OpenRead`), reduced once, cached by fingerprint | Accepted |
| [0050](0050-live-layers-in-a-static-site.md) | Live layers in a static site (browser-direct only) | Accepted |
| 0051 | Scheduled train positions from published timetables; never delays, "on time" or a live claim (its "never the track: no OpenStreetMap line" changed by ADR-0110) | Accepted |
| 0052 | Webcams: no layer until the terms are settled and a proxy exists (design only, nothing built) | Proposed |
| [0053](0053-proxy-trigger-for-live-sources.md) | A proxy for live sources as an M2 trigger | Proposed |
| 0054 | Static GTFS as a spec kind, counted per UAT; no feed means no value, not zero; "licence not stated" recorded | Accepted |
| 0055 | Declared checks in spec files: reported (warning by default), never loosened, values never changed | Accepted |
| 0056 | A source chip and a link onward on every value; collapsible sidebar; motion never animates a number through values that are not the data | Accepted |
| [0057](0057-indicator-concepts-and-cited-references.md) | Indicator concepts and cited reference values | Accepted |
| 0058 | Links between indicators found by the build: coefficients and control verdicts, never a cause | Accepted |
| [0059](0059-pipeline-modules-and-vertical-slices.md) | Pipeline modules as vertical slices, country-neutral Core | Accepted |
| 0060 | Spec-kind registry (an unknown kind is an error); sources as `<id>.source.json` data files | Accepted |
| [0061](0061-generic-table-and-points-kinds.md) | Generic `table` and `points` spec kinds | Accepted |
| [0062](0062-web-feature-folders-and-boundaries.md) | Web feature folders and import boundaries (ESLint) | Accepted |
| [0063](0063-artifact-contract-v4.md) | Artifact contract v4: codes, versions, `<cc>-` ids, country content as data; additive optional members need no bump; the current contract is 5 (ADR-0094) | Accepted |
| 0064 | Place files stay whole, one data bundle; revisit at >1 GB compressed bundle, >5 min `places` step, place file >1 MB / 150 KB gzip, or a second country (split by country first) | Accepted |
| 0065 | Contract v4 amended before release: examples per language, no catalog `featured` (folded into 0063) | Accepted |
| 0066 | Twins: places that started alike | Accepted |
| 0068 | ANM climate grids (NetCDF-4) via PureHDF, per UAT | Accepted |
| [0069](0069-corine-land-cover-per-uat.md) | CORINE Land Cover shares per UAT | Proposed |
| 0070 | Additive optional members within a contract version: absent = none, no version bump (folded into 0063) | Accepted |
| 0071 | Build speed: compute caches keyed by a hand-bumped `AnalysisVersion` + own code + inputs (golden tests pin them), `--keep`, comment-insensitive code hashes; since 2026-12-21 `gaps-series` reuses its files per dataset (`GapsSeriesState`), and SEAP, the exams, the protected areas and the OSM extract are cached | Accepted |
| 0072 | Tiered e2e gate: smoke + affected, full before release | Accepted |
| 0073 | God's Eye as a console | Accepted |
| 0074 | God's Eye time: one clock, event feed, all 28 city GTFS feeds drawn as scheduled (licence not stated, dropped if a publisher objects), following a vehicle; never live; feeds as patterns, profiles and trips (ADR-0094) | Accepted |
| 0075 | God's Eye area report, measure, pins, fixed-grammar questions, feature search index (layers that may carry person names left out) | Accepted |
| 0076 | CESTRIN road lines measured per place; SITUR registers counted per place, never a unit's name, contacts or ids | Accepted |
| 0077 | Business registers (ONRC, MF, ANAF) counted per place; never names, CUIs, addresses, phones or per-firm rows | Accepted |
| 0078 | Place page tabs with an Overview first | Accepted |
| 0079 | UX waves 3–5: joined-up pages | Accepted |
| 0080 | UX waves 6–7: context, swipe maps, sharing | Accepted |
| 0081 | No sideways scroll, names never squeezed, chart labels where room allows | Accepted |
| 0082 | Icons beside words everywhere, in two tables | Accepted |
| 0083 | The records behind a count, published only when they add up to it; legal-entity names only | Accepted |
| 0084 | Every value opens its details, its source table and, for counts, which ones | Accepted |
| [0085](0085-publishers-logos.md) | Publishers' logos beside their sources, a dark plate for white ones | Accepted |
| 0086 | Clusters: are neighbouring places alike? | Accepted |
| 0087 | Stand-outs: places with \|z\| ≥ 3 (owner, 2026-12-21; before 2.5) from what size and wealth predict; sensitive indicators never fitted | Accepted |
| 0088 | Links tested on changes | Accepted |
| 0089 | Rates for public money, harm and the mayor's continuity; civic × money allowed, justice × civic/identity stay forbidden | Accepted |
| 0090 | Relations: any indicator against every other, and several at once; age is a third link control | Accepted |
| 0091 | The evidence ladder: how sure is a pattern? The 2D reading uses the level's context file; never "robust" while earlier values failed to load (ADR-0094) | Accepted |
| 0092 | Computed axes: a difference, a ratio or a share of two indicators | Accepted |
| [0093](0093-key-events-on-time-charts.md) | Key events on time charts: cited dates from country content, a dotted line and an icon at their period | Accepted |
| [0094](0094-artifact-contract-v5.md) | Artifact contract v5: smaller files, the same values | Accepted |
| [0095](0095-colour-and-design-standard-held-by-tests.md) | One colour standard and one design scale, held by tests | Accepted |
| [0096](0096-what-links-found-leaves-out-and-vote-choice.md) | What Links found leaves out, and who voted for whom; presidential candidates are named | Accepted |
| [0097](0097-more-of-a-bad-thing-is-never-green.md) | More of a bad thing (deaths, divorces, losses) is never green, totals included | Accepted |
| [0098](0098-crime-and-justice-are-coloured-better-or-worse.md) | Crime and justice are coloured better or worse, still not ranked | Accepted |
| [0099](0099-the-page-moves-only-when-another-page-opens.md) | The page moves only when another page opens | Proposed |
| [0100](0100-one-knowledge-file-joins-the-indicators.md) | One knowledge file joins the indicators: concepts, relations, themes | Proposed |
| [0101](0101-links-compare-figures-of-the-same-years.md) | Links compare figures of the closest years, at most 10 apart; at most 20 links per dataset | Accepted |
| [0102](0102-a-figure-known-to-be-wrong-is-withheld.md) | A figure known to be wrong is withheld, not published with a warning (hospital distances, budget totals) | Accepted |
| [0103](0103-small-groups-are-shown-with-their-counts-not-ranked.md) | Small groups (under 20 people or firms) are shown with their counts, not ranked | Accepted |
| [0104](0104-written-views-filled-by-country-content.md) | Written views (what is here, the budget, generations) filled by country content | Accepted |
| [0105](0105-distances-between-places-start-where-people-live.md) | Distances between places start where people live (census grid), not in the middle of the box | Accepted |
| [0106](0106-no-change-across-a-break-in-the-series.md) | No change over time is given across a break in the series; the nearest start after it is offered | Accepted |
| [0107](0107-schools-on-the-map-at-checked-positions.md) | The ministry's schools on the map, only at positions that pass a check; three layers | Accepted |
| [0108](0108-the-air-at-the-nearest-station.md) | The air at the nearest station: measured values 2021–2024, never an estimate for the locality | Accepted |
| [0109](0109-things-on-the-map-shown-by-their-icons.md) | Things on the map are shown by their icons: one table for map, legend and lists; the colour stays on the disc | Accepted |
| [0110](0110-scheduled-trains-drawn-along-the-railway-track.md) | Scheduled trains drawn along the railway track: the timetable's points on OpenStreetMap's tracks, checked by the published metres; trains per line | Accepted |
| [0111](0111-city-vehicles-on-the-routes-their-feeds-publish.md) | City vehicles run on the routes their feeds publish (`shapes.txt`); a line that does not fit its stops is refused, never bent | Accepted |
| [0112](0112-a-story-is-its-link.md) | A story is its link: several God's Eye views with the author's captions in the address's fragment; no server, untrusted input | Accepted |
| [0113](0113-reach-by-train-is-stations-by-the-timetable.md) | Reach by train: the stations reached within 1, 2 and 3 hours by the timetable, never areas; 5 minutes assumed for a change | Accepted |
| [0114](0114-train-time-is-the-shortest-trip-of-the-median-weekday.md) | Train time to the capital and the county seat: the shortest scheduled trip of a day, on the median weekday of the timetable | Accepted |
| [0115](0115-trips-between-stations-by-one-scan.md) | A trip between two stations and a station's day (03:00–03:00) by the published timetable: one scan with the reach, 5 minutes assumed for a change | Accepted |
| [0116](0116-a-city-stops-departures-from-the-published-timetable.md) | A city stop's departures from the published timetable; approximate and worked-out times are marked, missing lines are named | Accepted |
| [0117](0117-finding-a-map-layer.md) | Finding a map layer: one search over every switchable layer, the ones used lately, and ready-made sets as country content, checked by the build | Accepted |
| [0118](0118-a-link-to-a-place-keeps-the-figure.md) | A link to a place keeps the figure: it opens that figure's row; connected data and value details keep the place | Accepted |
| [0119](0119-on-this-page.md) | "On this page": a floating button opens the list of a long page's sections, read from the page, each with a link to copy | Accepted |
| [0120](0120-from-a-count-to-its-things-on-the-map.md) | From a count to the things it counted on the map, and back: pairs of count and layer as country content, checked record by record by the build | Accepted |
| [0121](0121-one-figure-on-the-overview.md) | One figure on a place's Overview, picked in the neighbours card and kept in the address (`figure`) | Accepted |
| [0122](0122-a-flag-leads-to-what-it-means.md) | A value's flag is a link to what it means, in the list of flags on its dataset's page | Accepted |
| [0123](0123-one-pointed-place-in-every-view.md) | The place pointed at in a map, chart or list is marked in the page's other views (`PointedPlace`, `lxPointsAt`) | Accepted |
| [0124](0124-source-names-once-and-folded.md) | Three or more sources fold into "Sources (16)"; a block names its sources once; licence credits stay in full | Accepted |
| [0125](0125-questions-that-lead-into-analytics.md) | A figure leads to the Analytics tabs that can answer something about it, by one rule shared with the tabs | Accepted |
| [0126](0126-stand-outs-by-category.md) | A place's stand-outs are listed by category, the first few of each, with "Show all" | Accepted |
| [0127](0127-each-population-once-and-whom-it-counts.md) | A place's Overview shows each population once and says whom it counts; the headline tiles are gone from it | Accepted |
| [0128](0128-milder-words-for-what-a-check-found.md) | Milder words for what a check found: "almost vanishes" needs a real drop, one dataset is not one definition, "size" is named as density | Accepted |
| [0129](0129-a-note-about-some-places-stands-on-their-values.md) | What a source says about some places in some years is a flag on those values; source codes are published as words | Accepted |
| [0130](0130-a-note-about-places-in-three-kinds-and-beside-other-flags.md) | `placeFlags` works in three kinds of files, for named indicators and the places within one, beside another flag (Vâlcea's deaths); more members for `tempo-county`, `table` and `census-table` | Accepted |
| [0131](0131-council-votes-and-seats-and-the-mayors-majority.md) | Local and county councils' votes and seats, the Senate, the mayor's majority and the register of associations: own lines from 1 % and two counties, the first party always named, not tested by Links found | Accepted |
| [0132](0132-energy-places-from-registers-and-withheld-values.md) | Energy: CO2 sites placed by the EU registry's number, impossible values withheld with their sums, emissions "lower is better", a fifth theme; no prosumers (ANRE blocks automated access) | Accepted |
| [0133](0133-shares-with-a-ceiling-withheld-periods-and-the-last-sources-of-the-plan.md) | Shares above their maximum are withheld, `tempo-county` withholds a place for a span of years, projections never answer a theme, shelters never on a place, the place-files warning at 1,536 MB; no mountain areas, LEADER groups or CNAS shortage list | Accepted |
| [0134](0134-places-as-circles-sized-by-people.md) | Explore can draw places as circles whose area is their people, in the same colours; areas stay the default | Accepted |
| [0136](0136-a-scene-opens-where-its-highest-values-are.md) | A God's Eye scene that names no area opens on the county with the most of its highest values, and says so | Accepted |
| [0137](0137-a-day-of-trains.md) | "Play the whole day" of scheduled trains: on request only, about a minute and a half, by the hour under reduced motion, everything put back at the end | Accepted |
| [0138](0138-your-years-in-a-place.md) | A reader's year of birth on a place's Overview gives a few facts in the words and by the rules of the existing views; the year stays in the address | Proposed (assumed) |
| [0139](0139-place-tabs-by-theme.md) | On a wide window a place's category tabs stand under four themes; addresses unchanged, a narrow window keeps one row | Proposed (assumed) |
| [0140](0140-water-status-and-rated-map-categories.md) | Waters by status and dykes: km per place, not a number of water bodies; map categories may carry a rating from bad to good, drawn on the one colour scale | Proposed (assumed) |
| [0141](0141-noise-contours-mining-perimeters-and-lists-that-are-not-complete.md) | Noise contours in three classes and mining perimeters; a place outside an incomplete list has no value, never 0 | Proposed (assumed) |
| [0142](0142-seveso-sites-large-polluters-and-landfills.md) | Seveso sites and polluters per county, amounts of pollution and waste per UAT, landfills as points; a site never leaves the county its register names | Proposed (assumed) |
| [0143](0143-flood-zones-by-likelihood-a-second-layer.md) | ANAR's flood zones as a second layer coloured by the most likely flood that reaches the ground; IGSU's stays; non-commercial terms recorded | Accepted (details assumed) |
| [0144](0144-fewer-examples-and-links-that-say-something-new.md) | 91 correlation examples instead of 239; Links found keeps one link per pair of near-copies, none that one control explains by half, identity against five topics only and from 1 % of the residents, no shops, fuel, noise, crops or nature × nature; two breaks in own revenue without income tax | Accepted |
| [0145](0145-examples-in-every-analytics-tab.md) | Examples reviewed in every Analytics tab and new in Neighbours, Stand-outs and Relations; time charts may name places; one question on party and money (the county fund); three more rules for Links found; Stand-outs holds size and wealth equal | Accepted |
| [0146](0146-distance-from-a-large-city.md) | A dataset with the distance from the nearest of eleven large cities and an Analytics tab that shows an indicator along it, at two periods | Accepted (details assumed) |
| [0147](0147-places-like-yours.md) | On a municipality's page: the 20 places most alike today by five traits and how it stands beside them, without a score | Accepted (details assumed) |
