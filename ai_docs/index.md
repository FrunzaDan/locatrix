# Index

Open only the docs that match the task. A row with several docs: pick by name, not all.

| Read when... | File | Lines |
|---|---|---|
| New here; a term is unclear | [overview](architecture/overview.md) | 36 |
| Changing any code, data or text | [conventions](architecture/conventions.md) | 29 |
| Naming people, colours, sources, sensitive figures | [owner-rules](decisions/owner-rules.md) | 37 |
| How the pipeline runs, refreshes, caches | [pipeline](pipeline/pipeline.md) · [refresh](pipeline/pipeline-refresh.md) | 59 · 36 |
| Finding a source's code or defects | [modules](pipeline/modules.md) | 48 |
| Adding a dataset, ratio or overlay | [specs](pipeline/pipeline-specs.md) · [kinds](pipeline/spec-kinds.md) | 49 · 63 |
| Place names, ids, boundaries | [geography](pipeline/geography.md) | 37 |
| Published files, records, schemas | [files](pipeline/database.md) · [contract](pipeline/artifact-contract.md) · [places](pipeline/place-files.md) · [modelled](pipeline/indicator-kind.md) | 50 · 30 · 42 · 28 |
| Computed products (build side) | [links](pipeline/analytics-links.md) · [relations](pipeline/relations.md) · [twins](pipeline/twins.md) · [clusters](pipeline/clusters.md) · [standouts](pipeline/standouts.md) · [knowledge](pipeline/knowledge.md) | 51 · 48 · 33 · 30 · 29 · 49 |
| Comparing sources; firms; train time | [two-sources](pipeline/two-source-checks.md) · [firms](pipeline/business-registers.md) · [rail](pipeline/rail-travel-time.md) | 27 · 37 · 41 |
| Adding or moving a component, store or page | [structure](web/web-structure.md) | 67 |
| Scroll and Back; motion | [scroll](web/web-scroll.md) · [motion](web/web-motion.md) | 50 · 45 |
| Colour, flags, accessibility | [colour](web/web-colour-a11y.md) | 59 |
| Any text; translations | [language](web/language.md) · [i18n](web/i18n.md) | 101 · 59 |
| Map, overlays, computed values | [map](web/web-map.md) · [value views](web/web-value-views.md) | 61 · 33 |
| Player, print, embeds, Find, dashboard; events on charts | [views](web/web-views.md) · [events](web/key-events.md) | 58 · 46 |
| Place page, search; Compare | [place page](web/place-page-search.md) · [compare](web/web-compare.md) | 47 · 46 |
| Details beside a value; "which ones?" | [details](web/value-details.md) · [items](web/items.md) | 44 · 61 |
| Explore and Analytics URLs, tabs, downloads | [analytics](web/web-analytics.md) | 45 |
| One Analytics tab | [correlation](web/web-correlation.md) · [evidence](web/evidence.md) · [relations](web/web-relations.md) · [groups](web/web-groups.md) · [gaps](web/web-gaps.md) · [clusters](web/web-clusters.md) · [stand-outs](web/web-standouts.md) | 48 · 50 · 53 · 35 · 44 · 30 · 32 |
| God's Eye: start with the first | [overview](gods-eye/gods-eye.md) · [console](gods-eye/gods-eye-console.md) · [time](gods-eye/gods-eye-time.md) · [layers](gods-eye/gods-eye-layer-finder.md) · [analyst](gods-eye/gods-eye-analyst.md) | 58 · 33 · 61 · 32 · 38 |
| God's Eye: trains and city transit | [stations](gods-eye/gods-eye-stations.md) · [trips](gods-eye/gods-eye-trips.md) · [city stops](gods-eye/gods-eye-city-stops.md) | 40 · 45 · 51 |
| Browser tests | [running](testing/e2e-tests.md) · [what each covers](testing/e2e-specs.md) | 49 · 56 |
| Scripts and options; several agents | [build](workflows/build-and-run.md) · [multi-agent](workflows/multi-agent.md) | 51 · 53 |
| Known issues; continuing the last session | [status](workflows/status.md) · [handoff](workflows/handoff.md) | 72 · 41 |

## Feature map

Web = `src/UI/src/app/features/`, unit specs beside the code. Pipeline = `src/API/LocatrixApi/Locatrix.BusinessLogic/`, tests in `Locatrix.Tests/`.

| Feature | Web | Pipeline | Browser tests (`src/UI/e2e/`) |
|---|---|---|---|
| God's Eye | `gods-eye/` | `Sources/Gtfs/`, `Sources/OsmRail/` | `gods-eye*`, `timetable`, `train-trip`, `city-stop` |
| Analytics | `analytics/` | `Products/Links/`, `Relations/`, `Clusters/`, `Standouts/` | `analytics-*`, `correlation*` |
| Place page | `place/` | `Products/Places/`, `Knowledge/` | `place-*` |
| Compare | `compare/` | `Products/Places/` | `compare-*` |
| Data sources | - | `Sources/`; Romanian ones in `Countries/RO/Sources/` | - |
| Translations | `src/UI/src/locale/` | - | `i18n` |

For people, not for tasks: `README.md`, `ARCHITECTURE_AND_DESIGN.md`. Reasons for decisions: `Documentation/ADR/README.md`.
