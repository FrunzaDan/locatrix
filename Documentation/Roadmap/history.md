# History

Done work, one line per wave, oldest first. Details (per-agent work, gate numbers) are in git history and the ADRs.
When a wave ends, add its line here and delete its plan (`ai_docs/agent-waves.md`).

- **Milestone 1, waves 1–2** (2026-12-02, ADRs 0001–0016, 0018–0019): static pipeline and SPA; Dashboard, Explore, Datasets,
  Analytics, Data operations, God's Eye; Eurostat, INS TEMPO, census, ANOFM, air quality, ANM, USGS, protected areas,
  OSM; better/worse colours, own PMTiles writer, self-hosted basemap.
- **Wave 3** (2026-12-03, ADRs 0017, 0020–0022): floods, exams, local budgets, county series, population grid; yearly
  file splits.
- **Wave 4** (2026-12-03, ADRs 0023–0025): `RO_<SIRUTA>` ids with former ids, credits in every download, keyboard maps,
  axe on every page.
- **Waves 5–6** (2026-12-03, ADRs 0026–0029): Romanian translation (one build per language), catalog texts in
  Romanian, correlation 2D/3D.
- **Wave 7** (2026-12-04, ADR-0030): period and place in the URL, credits inside files, correlation in the browser.
- **Wave 8** (2026-12-04, ADRs 0031–0034): spec files, the country pack, JSON Schemas with generated TS, `--changed`.
- **Wave 9** (2026-12-04, ADRs 0035–0036): 66 → 124 datasets (TEMPO, Eurostat, OSM distances).
- **Wave 10** (2026-12-04, ADR-0037): place files and place pages, global search, About, changelog.
- **Wave 11a** (2026-12-04, ADR-0038): unchanged steps skipped, wave scripts in `tools/agents/`.
- **Wave 11** (2026-12-04): period player and change map (D5), per inhabitant / per km² (D4), PNG, print, embed (D7),
  dashboard (D10).
- **Wave 12** (2026-12-04, ADRs 0039–0040): data bundle tooling, dark mode, host checker (`Documentation/Hosting.md`).
- **Wave 13** (2026-12-04, ADRs 0041–0044): observed/modelled, two-source checks, scenes, catalog split.
- **Wave 14** (2026-12-04, ADR-0045): 23 cheap datasets, point counts, line overlays (155 datasets).
- **Wave 15** (2026-12-04/05, ADRs 0046–0049): public money, climate projections, elections, census identity,
  justice, deputies, sensitive indicators, 18 categories.
- **Wave 16** (2026-12-05, ADRs 0050–0053): live USGS earthquakes, scheduled trains from timetables, webcams rejected,
  Senate and older elections.
- **Audit fix wave** (2026-12-05): 21 audit findings fixed (per-dataset failure isolation, finite numbers, atomic
  writes, faster place files and polygon parsing).
- **UX wave** (2026-12-05, ADR-0056): collapsible sidebar, motion, a source chip on every value, links between pages.
- **Analytics wave** (2026-12-05): 67 correlation examples in a gallery, rank chart on Compare, indicator picker.
- **Wave 17** (2026-12-05, ADRs 0054–0055): city transit from 17 GTFS feeds, building age, locals 2016, Senate
  2008–2024, declared checks on 113 spec files; docs cleanup.
- **Wave 18** (2026-12-05, ADR-0057): cited EU targets, indicator concepts, three TEMPO tables.
- **UX wave 2** (2026-12-06): data-aware icons and motion (open choices O21).
- **Wave 19** (2026-12-06, ADR-0058): Links found, Groups, above/below the trend, "hard questions".
- **Modularity waves M1–M6** (2026-12-06, ADRs 0059–0064): spec kinds, sources as data, modules, country-neutral core,
  `table`/`points` kinds, web feature folders, contract v4; data partitioning measured, not adopted.
- **Wave 20** (2026-12-06/07, ADRs 0065–0069): Core seams, local budgets 2015–2023, 28 GTFS feeds, new TEMPO/ANPIS/RAN
  data, Gaps tab, correlation matrix, twins.
- **Wave 21** (2026-12-07, ADRs 0068, 0070): turnout range checks, Gaps examples, ANM 1 km climate grids. Data release
  `data-2026-12-07T15-38-37Z`.
- **Wave 22** (2026-12-07, ADRs 0071–0072): cached flood/climate analyses, comment-insensitive code hashes, tiered e2e
  gate, weighted Gaps.
- **Wave A** (2026-12-07, ADR-0073): God's Eye as a console (view summary, status strip, nearby, command box).
- **Wave B** (2026-12-07, ADR-0074): God's Eye timeline, scheduled city transit from 28 feeds, following a vehicle.
- **Wave C** (2026-12-08, ADR-0075): drawing and area report, watch list, command questions, feature search.
- **Owner answers to waves B and C** (2026-12-08): metro times interpolated, EMSC live layer.
- **Public-information credits** (2026-12-08): INS phone confirmation (Research 06); Law 179/2022 credit line.
- **Wave 23** (2026-12-08, ADR-0076): CESTRIN road programme and roadside points, SITUR registers.
- **Wave 24** (2026-12-09, ADR-0077, Research 13): business sector (ONRC, MF statements, INS/Eurostat tables);
  `RawStore` refuses short bodies.
- **Place page tabs and UX waves 3–5** (2026-12-09, ADRs 0078–0079): tabbed place and dataset pages with Overviews,
  category pages, previews, palette, page transitions. Data release `data-2026-12-10T05-35-48Z`.
- **UX waves 6–7** (2026-12-10, ADR-0080): among all places, what changed, swipe maps, breaks on series, Find places,
  share card.
- **ADR-0080 amendments** (2026-12-10): top and bottom chart, saved views, picking places on the correlation chart,
  richer hovers.
- **Layout wave** (2026-12-11, ADR-0081): no page scrolls sideways (flag chips wrap, hidden tables wrapped, content
  column clipped, `layout-overflow.spec.ts` smoke check); names never squeezed (shared flags said once, two-line
  names, aligned mover cards); period player, correlation controls, trend tiles, composition key; 2D chart names
  places where room allows (`label-placement.ts`), 3D names ≤ 5 places, an axis key and the shared hover card; count
  units take plural forms from the pipeline (`unitForms`, "de" from 20 kept). Data release `data-2026-12-11T07-09-54Z`.
- **Icons wave** (2026-12-11, ADR-0082): section headings, actions, toggles and notices across every page lead with a
  thin Material Symbols icon (`lx-head-icon`; icon outside the i18n text); onward icons nudge, refresh-like ones
  turn; one spinner and shared keyframes; icons split into a first-download table and a lazy one (`withIcons()`).
- **Publishers' logos** (2026-12-11, ADR-0085): a `logos` step finds each source's icon and logo on its publisher's
  site (60 source files and 20 GTFS feeds point at it) or its CKAN organisation; 90 of 96 sources have one. White logos
  are flagged `logoLight` and drawn with a 1 px dark contour on light pages; `lx-source-logo` on About and dataset pages.
- **Analytics wave** (2026-12-11, ADRs 0086–0089, eight agents): Clusters tab and `clusters` step (queen neighbours,
  Moran's I, local clusters); Stand-outs tab, place-page section and `standouts` step (rank residuals on size and
  wealth); links tested on changes; seven rate datasets (public money per inhabitant, Saligny paid share, safety,
  deaths by cause, logging, fires) and `ro-mayor-continuity`; examples 90 → 149 correlations, 5 → 31 Groups, 6 → 21 Gaps.
- **Finishing wave** (2026-12-14, seven agents, leftovers first): CSV/XLSX readers fail loudly (whole raw cache scanned,
  0 hits); changelog ids rewritten after renames (`formerId`); overlay byte sizes; `timetable-stops` index and "Show
  departures" only where a station is found; direction-aware stand-out rank, `soplace`, Gaps theme chips, "pp" in
  residuals; shell and place-overview styles under budget; `ro-road-opened-km` from CESTRIN dates; SITUR zeros
  reported; `points` decimal and thousands options; Ploiești as the 29th city feed (long calendar averaged to its main
  dated service); local budgets 2025 (series 1999–2025).
- **Finishing wave 3** (2026-12-14, thirteen agents): boundary levels re-hashed on keep and logos kept after a failed
  fetch (a no-change plain build keeps 297 of 299 steps); SEAP's 78 MB XLS validated from disk (~4 MB); build report
  6.06 → 0.88 MB (issue lists per step, loaded on demand); Gaps measures per period (`gaps-series`; lau example 2.71 MB
  → 136 kB gzip); region population sums, so business per-1,000 ratios have region values; MF 2025 by CAEN Rev.3;
  `ro-graduates-level-form-county` and `ro-registered-unemployed-per-1000`; 218 old budget names aliased (627 → 27
  unmatched); Suceava 2017 communes subtotal and Vrancea 2008 transfers fixed; check warnings 72 → 53, each worded;
  2 ski slopes placed; UATs under ~1 px drawn as dots; the 3D turn by public API; two e2e specs fixed.
- **Finishing wave 2** (2026-12-14, five agents): `build --changed` also runs code-changed steps; every published file
  hashed and re-checked on keep (`build.part-changed`, ADR-0038 amended); strict XLS (`BiffValidator`) and ODS, reader
  errors name the raw file on an exact match; twins split per county (172 → ~17 kB gzip per page); `GeoEntity.memberOf`
  (county → region) and "Show departures" for regions; initial bundle 710.6 → 567.8 kB (providers per component, guard
  spec). Owner: 2025 budget "X" lines publish no value; 5 misspelt UAT names aliased (`LocalBudgetSpellings`).
- **Leftovers session** (2026-12-14, no agents): MDLPA and local-budget files that cannot be read are warned and
  skipped; Gaps series files carry population-weighted measures for rates, so the weighted Gaps view loads only the
  shown years; 37 PNDL/PNRR payment misspellings aliased (`MdlpaPaymentSpellings`); SITUR "-" published as no value
  (`situr.no_number`), not 0.
- **Leftovers wave** (2026-12-15, agents P, V, E): packed UAT and protected-area coordinates and an own point-in-area
  index (published bytes unchanged over 9,887 files); a headless browser look at everything since ADR-0081 with 5 UI
  fixes; e2e axe in the page with violations only (full desktop 871 → 666 s); infant mortality per UAT lower-is-better;
  product fingerprints follow indicator definitions (`StepFingerprint.DatasetPart`).
- **Ties in place ranks** (2026-12-15, owner): percentile = share strictly worse, `latest.tied` in place files, "Same
  value as X %" when the tie is the largest share, place-page stand-outs without values over a quarter of places share
  (ADR-0037 amendment).
- **UI leftovers** (2026-12-17, ADR-0085 amendments): 3D label styles flattened, layer panel clear of the status strip,
  light logos on a dark plate, no empty gaps in the dossier, the publisher's icon in every credit line.
- **Relations wave** (2026-12-17, ADRs 0090–0092): nine research agents read every published value (Research 14:
  findings, data nature, defects); `relations` files and the Relations tab (What goes with…, Explain…); the evidence
  ladder on 2D; computed axes (A − B, A ÷ B, A as % of B) and `xFrom`; age as a third link control (stand-outs
  unchanged); census identity shares (69, ÷ the table's total) and confidential-cell warnings; `check.step` for
  unflagged breaks; Groups matched neighbours (`gmatch`); examples 155 → 236 correlations, 31 → 40 Groups.
