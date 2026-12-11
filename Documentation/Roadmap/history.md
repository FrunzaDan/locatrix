# History

What each wave built and the checks it ended on. One section per wave, newest last. The running wave has its own plan
(`agent-plan-<date>.md`); when it is done, its summary moves here and the plan is deleted (`ai_docs/agent-waves.md`).
The per-wave plans of waves 1–15 were folded in here on 2026-12-05.

## Milestone 1 and waves 1–2 (2026-12-02)

- Docs, ADRs 0001–0013, a .NET pipeline publishing static artifacts and an Angular SPA reading them (ADR-0001).
- Pages: Dashboard, Explore (choropleth, rankings, trend, CSV/GeoJSON), Datasets, Analytics (compare, correlation),
  Data operations, God's Eye (fills by county then UAT, dossier, search, URL state; overlays ADR-0013).
- Data: Eurostat regional, INS TEMPO per UAT (dwellings, tourism, school population, vital events, medical staff,
  dwelling stock), census 2021 (ages, dwellings; ExcelDataReader, MIT), ANOFM (OGL), air quality from EEA E1a (every
  pollutant, rated against EU limits today and 2030), ANM stations, USGS earthquakes, protected areas, OSM pharmacies
  and stops (ODbL, own PBF reader, ADR-0018), derived ratios (ADR-0012).
- Better/worse colours (ADR-0015), Eurostat flags in words (ADR-0009), own PMTiles writer and UAT boundary tiles
  (ADR-0016), self-hosted Protomaps basemap (ADR-0019), bad-link notice, data disclaimer.
- Checks: .NET 238, web 151, e2e 42.

## Wave 3 (2026-12-03): more open Romanian sources

- Floods from IGSU's FileGDB (ADR-0017, own reader), exams EN/Bac per UAT (ADR-0020, < 10 candidates withheld), local
  budgets 1999–2014 and 2024 (ADR-0021), county series (vehicles, beds, health units, CNAS), TEMPO health and networks,
  the population grid (ADR-0022). Large datasets split per year with manifests (`coverage`, `earlier`).
- Checks: .NET 455, web 176, e2e 42; a full build from scratch identical to the published data.

## Wave 4 (2026-12-03): ids, credits, flags, accessibility

- UAT ids `RO_<SIRUTA>` with former ids (ADR-0023); credits in every download (ADR-0025); flags everywhere and series
  breaks; keyboard maps and table alternatives (ADR-0024), axe WCAG 2.2 AA on every page.
- Checks: .NET 468, web 246, e2e 54.

## Waves 5–6 (2026-12-03): Romanian

- `$localize`, one build per language `/en/` and `/ro/` (ADR-0026); every page translated; catalog texts in Romanian
  from the pipeline (ADR-0029); a missing translation fails the build. Small UI work: new-tab links, Excel parts, map
  keys help, OSM coverage gaps (ADR-0027). Correlation examples and the 2D/3D tabs (ADR-0028), rating colours, motion.
- Checks: .NET 497, web 366, e2e 74.

## Wave 7 (2026-12-04): open work (workstream A)

- Explore period and place in the URL; credits inside every published file; correlation options computed in the
  browser (ADR-0030); budget ratios, UAT area and density.
- Checks: .NET 522, web 416, i18n 789, e2e 80.

## Wave 8 (2026-12-04): modular data (workstream B)

- Dataset spec files (ADR-0031), the country pack (ADR-0032), JSON Schemas with generated TS (ADR-0033), dependents
  and `--changed` (ADR-0034). A full rebuild was byte-identical to the one before.

## Wave 9 (2026-12-04): more data on spec files (workstream C)

- 11 TEMPO UAT matrices with ratios, ages by sex, development regions (ADR-0035), 16 Eurostat datasets, OSM counts and
  distance to the nearest hospital/pharmacy (ADR-0036), health lists. Data: 66 → 124 datasets, 460 → 998 indicators.

## Wave 10 (2026-12-04): place files, place pages, search

- Place files (ADR-0037: one place's every series, rank, percentile, band rank), `/places/<id>`, global search,
  distribution strip, About page, changelog and freshness. A UAT page reads 167 KB instead of 174 MB.
- Checks: .NET 727, web 559, i18n 976, e2e 100; full build 19 min.

## Wave 11a (2026-12-04): faster development (ADR-0038)

- Unchanged steps skipped (a no-change build 2.8 s instead of ~20 min), the flood cache, incremental place files, wave
  scripts in `tools/agents/`, `check.sh`, the notes split to ≤ 60 lines.
- Checks: .NET 771, web 559, i18n 977, e2e 100.

## Wave 11 (2026-12-04): time, per inhabitant, take-away, dashboard

- Play through periods and the change map (D5), per inhabitant / per km² in the browser (D4, ADR-0030 amendment),
  PNG, print and `/embed/map` (D7), the dashboard rework (D10), the build report's source lists in a sidecar.
- Checks: .NET 777, web 687, i18n 1091, e2e 121.

## Wave 12 (2026-12-04): release readiness

- Data bundle tooling (ADR-0039, proposed; data stays in git for now), dark mode (ADR-0040), host checker and samples
  (`Documentation/Hosting.md`), e2e performance budgets, the flood package's validity check.
- Checks: .NET 789, web 737, i18n 1108, e2e 143.

## Wave 13 (2026-12-04): no new data (ADRs 0041–0044)

- Observed/modelled kind, the difference view, derived signed sums, `uat` on every point overlay, two-source checks,
  5 God's Eye scenes, 16 correlation templates, the catalog split into core, details and texts.
- Checks: .NET 893, web 815, i18n 1266, e2e 162.

## Wave 14 (2026-12-04): cheap new data (ADR-0045)

- 23 datasets: 7 TEMPO per UAT, `tempo-county` with 7 county datasets, ANCPI cadastre monthly, teachers, PNRR
  chargers, INP museums and worship, rail service; `point-count` (FIRMS, earthquakes, monuments); overlays by year and
  line overlays (ANAR rivers, lakes, dams, rail stations). Research 08: no per-UAT crime source exists.
- Checks: .NET 1028, web 845, i18n 1274, e2e 169; 155 datasets.

## Wave 15 (2026-12-04/05): new kinds (ADRs 0046–0049)

- Public money (EU projects, MDLPA programmes, SEAP; one `UatNameMatcher`), RO-ADAPT climate projections (modelled,
  with a model band), APIA land, elections (turnout 2009–2025, mayor's party), census identity, justice per county,
  deputies per county (the only named people), 18 categories, sensitive and categorical indicators without rank,
  place-page sections, one description file per dataset, large-file reads.
- Checks: .NET 1311, web 920, i18n 1319, e2e 184; 182 datasets, 1,288 indicators, 52 sources.

## Wave 16 (2026-12-05): live, timetables, elections, the Senate (ADRs 0050–0053)

- Live USGS earthquakes in God's Eye (browser-direct, off by default, "Live · not checked by Locatrix", History | Now;
  ADR-0050); scheduled trains from the published timetables (`timetables/RO.json`, a 24 h clock, next departures;
  ADR-0051); webcams: none passes the allow-list (Research 09, ADR-0052); no proxy yet (ADR-0053).
- Data: POIM EU money per county; RO-ADAPT to 2 decimals; K's four TEMPO justice and unemployment datasets; parliament
  2012 and presidential 2019 turnout; voters by age group and sex 2019–2025; national-minority deputies and the 2024
  Senate (134 senators). AEP matching moved to the shared `UatNameMatcher`.
- Web: justice and programme-money cautions; correlation notes in CSV/PNG; `checks.json` loaded on scroll (a jump past
  its marker now counts as seen); lighter Analytics defaults (3D 1.17 MB → 0.31 MB gzip). Research 10 (ANCOM, ANRE,
  Urban Atlas, building age, city GTFS).
- Checks: .NET 1364, web 1001, i18n 1421, e2e 199 + 2 skipped; 192 datasets, 1,427 indicators, 53 sources; bundle
  initial 643.00 kB.

## Audit fix wave (2026-12-05): bug hunt, performance audit and fixes

- Audit (3 agents, each finding proved by a failing test, FE/BE re-run by CT): 21 findings. Fixes (6 agents in clones):
  - Pipeline: a dataset whose publish throws fails alone (`build.failed`), the run still writes its report and catalog;
    every number parse goes through `Text/Numbers.TryParseFinite` (NaN/±∞ refused; `Architecture/NumberParsingTests`),
    non-finite values dropped at publish (`observation.non-finite`); `build.empty`; atomic artifact writes (temp file +
    move); a kept dataset's `observations.json` must parse with the catalog's id/version and its yearly files exist;
    `--changed` with nothing changed still checks validity; a validity check that throws (incl. `FloodValidity`) leaves
    `source.validity-unknown`; unknown or valueless CLI options exit 2.
  - Performance: place files incremental on a plain build (20.8 s → ~3 s); boundaries fingerprinted by
    `StepCode.BoundariesHash` (ADR-0038 amendment), not the MVID; UAT polygons and protected areas parsed once per run
    (`RunMemo`, 16.7 s → 4.1 s, peak heap 868 → 718 MB).
  - Web: God's Eye scenes (focus after Leave, Back while loading, a second scene while loading: `UrlWrites.forget()`),
    `trains=1` in the URL and off when leaving the page; dashboard headline deltas in pp for `%` units; place-name
    collation from `countryContent.collation`; "pp" translated in difference views; a dev-proxy page instead of a blank
    502 under a one-language `run.sh`; an e2e helper re-reading `entities.json` 3,182 times (the one red e2e test).
  - Scenes: `CatalogScenes` refuses a level or compare period God's Eye would not show. Timetable days (CT-02): not a
    bug (no `Zile` documentation; the data proves the reading); bit 7 left unread, reported as info
    `timetables.holiday-bit` (assumed).
- Checks: .NET 1459, web 1012, i18n 1421, e2e 203 + 2 skipped; bundle initial 643.10 kB; a plain rebuild into a copy
  of the published data: 0 data files differ.

## UX wave (2026-12-05): motion, sources on every value, links, collapsible sidebar (ADR-0056)

- Six agents (web only). Shell: collapsible icon-rail sidebar (`[`, remembered), route progress bar, shortcuts sheet,
  recent items in search, back to top, fragment scrolling. Shared: motion tokens, skeletons, `lx-source-chip` under
  every KPI, chart, table, list and panel, linking to About's new "Sources" list; breadcrumbs, "Open in…" menus,
  filter chips, sticky section navigation with scroll spy on place pages, legend hover highlighting on maps.
- God's Eye: opacity 20 % by default (slider 10–100 %); open scene 47–56 → 5–8 ms; dossier close 344 → 135 ms; Leave
  returns to the map before the first scene (owner's manual test found it did nothing; ADR-0043 amendment).
- Gotchas found: empty `*.ro.xlf` files and 41 translation files crashed the localized `ng build` (lmdb); fixed by
  `cli.cache.enabled: false`. A global ripple provider pulled 31 kB into main (removed).
- Checks: .NET 1466, web 1096, i18n 1485, e2e 220 passed + 2 skipped (3 timing failures under load, all pass alone);
  bundle initial 670.03 kB.

## Analytics wave (2026-12-05): more examples, cases that move

- Four agents (web and template content). 67 correlation examples (28 new, each checked on published data; sensitive
  ones within ADR-0048, with caveats), every example themed; a searchable gallery with theme chips and badges, a
  stepper (↑/↓, Surprise me) with the case sliding in the direction of travel and dots moving per place; places
  furthest above/below the trend. Compare: Values | Ranks (bump chart, risers and fallers, Play). A searchable
  indicator picker on Explore, God's Eye and Analytics (1,403 indicators; opening no longer blocks ~1.4 s).
- Fixed after: overlay switch-off left the layer drawn (`onlyFeaturesChanged`); a place alone at its level is not
  ranked. Shorter runs: timing specs in their own Playwright project (`timing`, one worker); `npm run e2e:changed` /
  `./build-test.sh --changed`.
- Checks: web 1169, i18n strict clean, e2e desktop 216 passed (2 skipped), timing 20 passed.

## Wave 17 (2026-12-05): transit, building age, older elections, declared checks (ADRs 0054–0055)

- Eight agents in clones. Data: `ro-city-transit` from 17 static GTFS feeds (TPBI + 16 external.gtfs.ro; stops, routes,
  average-weekday departures for 172 UATs, 18 counties, the country; the generic `gtfs-static` kind, licence not stated,
  O16) and `ro-city-transit-per-1000`; `ro-census-2021-building-age` (all of table 7.8 per county: 183 indicators) and
  its shares before 1991 / after 2010; locals 2016 in `ro-turnout-local` and `ro-mayor-party` (totals equal BEC's; 2008
  not reachable); the Senate 2008–2024 by form posts (`IRawStore.PostFormAsync`; 745 senator entries).
- Declared checks (ADR-0055): a `checks` block on 113 spec files, run before publishing; first run 42 warnings in 13
  datasets, 5 published → partial on real source defects; no value changed.
- Web: the train clock in the URL (`tdate=`, `ttime=`), departures behind a button and across midnight; "Points nearby"
  in God's Eye and on place pages. Research 11 (what is left of Research 07; six next sources with licences).
- Docs cleanup (owner): finished plans folded into history and deleted; Research 06 and 05 compacted, Research 10 merged
  into one file, `Domain_Model.md` into `ARCHITECTURE_AND_DESIGN.md`; new notes `spec-kinds`, `web-correlation`,
  `web-motion`; every ai_docs concept note at about 60 lines or fewer.
- Checks: .NET 1531, web 153 files, i18n 1724, e2e desktop 215 passed (8 failures under load, all pass alone),
  timing 20 passed; budget remeasured; pipeline build 1,609 s, exit 0.

## Wave 18 (2026-12-05): cited targets, indicator concepts, fixes, three TEMPO tables (ADR-0057)

- Five agents in clones (owner's go: "do 4"). Phase 0: `IndicatorDefinition.Concept` / `.Reference`, `CitedReference`,
  spec members, publisher checks, generated schemas and TS.
- A: five cited EU targets on NUTS 2 indicators (employment 20–64 ≥ 78 %, NEET 15–29 ≤ 9 %, early leavers ≤ 9 %,
  tertiary 25–34 ≥ 45 %, all from 2030; R&D ≥ 3 % of GDP); maps, legend, tooltip, panels, place page and dossier compare
  with the target and link the act; amber, never red, before 2030. Rejected targets listed in ADR-0057.
- B: concepts on 5 population/area indicators; per inhabitant, per km² and dot size find denominators in the catalog
  (environment lists removed); Explore's drill-down replaces a county-only population and says so. Main session: a
  published dataset wins a tie over a partial one.
- C: "Points nearby" a checkbox per layer (rail stations 65 kB instead of 1.65 MB); "Show departures" says what it loads
  and when there is no station; print loads "Two sources" on Ctrl/Cmd+P and the print media query.
- D: dark bivariate "both high" 2.15:1 → 3.18:1 (`BIVARIATE_DARK`, legend themed); `/` search proven by tests.
- E: `ro-libraries-uat` (ART101B), `ro-education-units-uat` (SCL101C, 13 levels), `ro-spectators-uat` (ART112A, ~105
  localities): spec files only, 3 values hand-checked against TEMPO; partial from strict coverage checks on sparse levels.
- Checks: .NET 1558, web 156 files / 1221 tests, i18n 1734, e2e desktop 235 passed (2 axe timeouts under load, 13/13
  alone), timing 20 passed; `build-test.sh` 17.5 min. Data rebuilt per merge with `--only` (all exit 0).

## UX wave 2 (2026-12-06): motion and data-aware icons

- Six web agents (A–F), owner's go. Phase 0: `utils/data-icons.ts` (`categoryIcon` for the 18 catalog categories,
  `changeIcon`, `LIVE_LAYER_ICON`) and Material Symbols paths. Correlation examples fold open and closed on 2D and 3D,
  state kept across tabs; stat chips with an r scale; a one-time 3D quarter turn. Dropdowns (select, menu, autocomplete)
  unroll from their trigger and fold back; tabs' ink bar glides; disclosures close as they open; tables settle after sorts.
- Pages: Analytics tabs slide by direction, rank step arrows; dashboard KPI category icons and change arrows, "Recently
  changed" timeline; place hero chips, section-nav icons and sliding marker, percentile meters; map fills cross-fade,
  hover glow, legend marks the hovered place, period track, magnitude-sized live rings, overlay category and geometry
  icons; dataset cards with category icons, a freshness dot and level/period strips; licence-kind icons on About; Data
  operations grouped by severity; search type icons; page headers with icons.
- Merge: no conflicts; one duplicate icon (`compare_arrows`, A and D) removed; relative dates moved into
  `utils/format.ts` (`formatDaysAgo`). Checks: .NET 1558, web 1280, i18n 1739, e2e 233 passed + 2 skipped (4 timeouts
  under load, all pass alone); initial bundle 688.67 kB (warning budget 695 kB). Open choices: roadmap O21.

## Wave 19 (2026-12-06): more analytics (links found, groups, beats expectations, hard questions)

- Owner's go ("go, use more agents"); five agents (L, U, G, R, Q) in APFS clones. Phase 0: `links.json` contract
  (`Domain/Build/Links.cs`, ADR-0058), `LocatrixDataSource.links()`, Analytics tabs `groups` and `links` with their URL
  keys and stub panels, `utils/place-groups.ts`, identity × justice never combined (ADR-0048 amendment).
- Pipeline (L): step `links` tests every allowed pair of rate-like observed indicators per level, across categories only,
  without same-measure families declared by the pack (`age-structure`, `farmland`, `jobs-and-revenue`), |ρ| ≥ 0.5,
  n ≥ 30, caps 25 per category pair / 4 per indicator / 300 per level; partial ρ under `size` and `wealth`; sign within
  parent places. Real tree: counties 290 links of 3,284 strong, municipalities 57 of 124; step 0.8 s, 174 KB.
- Web: "Links found" tab (U: filters, sorts, verdicts holds/weakens/vanishes/flips, opens 2D/3D, CSV with credits);
  "Groups" tab (G: region, size fifths, urban/rural, mayor's party; per inhabitant; within the same size band; strip
  chart; 5 examples incl. PNDL and Saligny by mayor's party); "Above or below the trend" map and the paradox check in
  Correlation (R); theme "Hard questions" / „Întrebări dificile” with 11 checked examples (Q; 78 examples in 10 themes).
- Merge: no conflicts. Fixed at the gate: two links e2e assumptions met by real data (grouped counts, a first row
  whose side is the wealth control); the Analytics axe check now waits for the correlation reading (labels floated
  mid-transition, 1 in 5); `gods-eye` and `gods-eye-live` data budgets from their larger mode (50 vs 56 requests run to
  run). Performance budget file regenerated.
- Checks: .NET 1602/1602; web 178 files / 1356 tests; i18n 1975/1975; initial bundle 691.66 kB (164.46 kB transfer);
  e2e timing 27 passed; e2e desktop 243 passed, 2 skipped, 5 failed under load (two test fixes above, three 60 s
  timeouts: live axe, two place pages), all passing alone (23/23), the new specs 20/20 twice, Analytics axe 10/10.
- Found: turnout above 100 % in 330 UAT rows, not named by the build report (roadmap, open work).

## Modularity waves M1 and M2 (2026-12-06): spec kinds, sources as data, modules, a country-neutral core

- The owner's modularity plan (ADRs 0059–0063, all accepted): phases 0–4 in two waves, without check-ins (owner:
  "allow proceeding automatically until phase 4", later extended to phases 5–8). Every change is structural, and
  each is proved by a full forced build against a baseline of the code before the waves: 216/216 dataset and overlay
  versions are identical, with the same sources and the same steps and statuses.
- Phase 0 (main session): ratchet tests in `Locatrix.Tests/Architecture` (`CountryNeutralityTests`, `FileSizeTests`
  ≤ 600 lines); ESLint import zones per web layer and `max-lines` 600 with a `NOT_YET_SPLIT` list; `ISpecKind`,
  `SpecFileChecker`.
- M1, seven agents:
  - S: 53 `*.source.json` files with a schema; `SourceRegistry` 692 → 81 lines.
  - K: the seven spec kinds as `ISpecKind` classes next to their builders; loader 821 → 153 lines.
  - D: census tables, local-budget lines and RO-ADAPT parameters became spec files of three new kinds.
  - P: `IPipelineStep`, `StepExecutor` and phases; `PipelineRunner` 920 → 212 lines.
  - Q: `ArtifactPublisher` 826 → 123 lines plus 18 publishing classes.
  - L and N: the other large files were split. 18 backend files were over 600 lines; one is left (`TempoCountyBuilder`).
- M2:
  - Mechanical move (main session): 324 files into `Core/`, `Sources/<Provider>/`, `Products/` and
    `Countries/RO/{Geography,Text,Sources/<Publisher>}/`; namespaces = folders; tests mirror the tree.
  - A: `IPipelineModule` and `PipelineModules.All` (37 modules, the pack included); the DI file 220 → 51 lines; spec
    kinds from modules; the code hash per module (shared + module + declared `Uses`); `ModuleBoundaryTests`.
  - C (phase 3): `ICountryPack` supplies the adjective, the lowest-level polygons, the OSM extract, the FIRMS country
    and the basemap area; `LowestLevelPlacing`; `SeriesBreak`, `SchoolYear` and `LevelSums` moved to Core. The country
    allow-list is empty: no generic file names Romania.
  - R: 44 module READMEs (each source defect has one home), `ai_docs/modules.md`, and the `pipeline-sources-*` notes
    turned into indexes.
- Checks:
  - M1: `./build-test.sh` gave .NET 1657/1657, web 178 files / 1356 tests, e2e timing 27 and e2e desktop 241 + 2
    skipped. 7 tests timed out under load; all 7 pass alone.
  - M2: .NET 1678/1678 and format clean. A plain build after the forced one kept every step (2 s).
  - Known differences: steps inside a phase run in module order; the place files' internal `format` hash changed once.

## Modularity wave M3 (2026-12-06): generic `table` and `points` kinds, the large web files split

- Phase 5 and the first half of phase 6, seven agents:
  - T: the `table` kind (`Sources/Tabular`, ADR-0061 amendment). No builder could be re-expressed without logic
    (PNRR chargers matched 2,298 of 2,299 UAT values but needs Bucharest sectors and partial county sums; teachers by
    grade and health-unit history need computed values), so the C# stays.
  - Q: the `points` kind; new overlay `ro-wastewater-plants` (ANAR, Directive 91/271/EEC report 2022, CC BY 4.0, 1,622
    points; values checked by hand against the file and ANAR's register).
  - G, K, M, E, P: God's Eye 3,147 → 308 lines, correlation panel 2,422 → 227, choropleth map 2,088 → 514, Explore
    1,501 → 254, groups panel 1,155 → 424, place page 914 → 591, compare panel 881 → 587, dashboard 785 → 537;
    `utils/util.spec.ts` split per util. Pattern: page-provided services, pure helpers, children, a folder README
    (ADR-0062 progress). `NOT_YET_SPLIT` holds only `correlation-templates.ts` (leaves in M5).
  - Main session: a race in `analytics-gallery.spec.ts` ("carry icons" counted chips before the next case drew).
- Checks: `./build-test.sh` gave .NET 1754/1754, web 192 files / 1,360 tests, e2e timing 27, e2e desktop 245 + 2
  skipped. 3 timed out under load (live axe, two place pages) and pass alone in 44–50 s; the pre-M3 code takes the
  same 43–48 s, so they were slow before. Schemas unchanged. The new overlay was built in the real tree
  (`build --only ro-wastewater-plants`, version `ba734ef0`).

## Modularity wave M4 (2026-12-06): web feature folders, enforced boundaries, live-feed adapters

- L: `LiveFeedAdapter` registry (a const map keyed by `LiveLayerInfo.kind`); USGS earthquakes is the first adapter and
  holds every earthquake word (ids kept); an unknown kind is shown in the panel, warned once, never fetched or drawn.
- F: the move to `core/`, `shared/`, `features/<page>/` and `shell/` as a re-runnable script (scratchpad), run on the
  real tree after L: 643 files, 1,728 import specifiers, nothing else changed. ESLint zones per ADR-0062's amendment
  (shared may use all of core; the shell is the root's frame). The phase-0 inline disables are gone.
- Main session: notes, READMEs, code comments and C# doc comments pointed at the new paths (161 mentions; schema
  descriptions regenerated); `PublishedCreditsTests` reads `core/data/download-credits.ts`; the three e2e tests that
  take 43–56 s alone (place pages, live axe) are `test.slow()`, like the existing heavy ones.
- Checks: `./build-test.sh` gave .NET 1754/1754, web 194 files / 1,368 tests, e2e timing 27, e2e desktop 246 + 2
  skipped; the 3 slow tests passed alone (before they were marked slow). No data change.

## Modularity wave M5 (2026-12-06): artifact contract v4 (ADR-0063)

- V: one `ContractVersion.Current = 4` on every artifact kind, checked by every C# and web reader (the version before
  is still read for one release; anything else is refused, and the app says the data is newer or older than it);
  codes as `[{scheme, value}]` from the pack (`CodeSchemes`, `LocalCodeScheme`); `GeoMatcher.ByCode`.
- I: 11 overlays renamed to `ro-…` (the five OSM point layers to `ro-osm-<name>-points`, because the plain names are
  point-count dataset ids); `formerIds`, `StepIdRules`, `FormerFolders`; old links open and are rewritten by a route
  guard; `LiveLayerInfo.feed` (`usgs-geojson`) picks the live adapter.
- C: country content as data: `Countries/RO/Content/*.json`, the `content` step (ids checked, bad entries reported),
  `content/RO.json` and the lazy `content/RO.examples.json`; 419 texts moved from code and XLIFF, all matched; the app
  holds no dataset id (ESLint `NO_COUNTRY_IDS`), and `NOT_YET_SPLIT` is empty.
- Main session: merge fixes (test packs, `PREVIOUS_VERSION.newKind` for content); a full forced build compared with
  the data before: 20,531,860 values in 199 datasets, 63,506 overlay features (old ids mapped), 3,232 entities and
  codes, 3,232 place files, sources, checks and links all equal; the same step statuses and issue codes (plus the
  `content` step). The dashboard changelog e2e follows what the card shows (18 map layers changed on 2026-12-06).
  Performance budgets re-measured: uncompressed data +4–20 % per page (the codes list), compressed +0.3–2 %; the 3D
  correlation tab +11.6 % compressed data (the examples file holds both languages) against −1.1 % JS.
- Checks: `./build-test.sh` gave .NET 1821/1821, web 199 files, e2e timing 27; e2e desktop 241 passed, 1 skipped,
  2 failed (the two above, fixed; 28/28 on rerun) and 10 not run after the serial performance failure (passed on rerun).

## Modularity phase 8 (M6, 2026-12-06): data partitioning measured, not adopted (ADR-0064)

- Place files: 3,233 files, 788 MB; a municipality file holds 119 datasets' versions and series, so a change to one
  municipality-level dataset rewrites all 3,181 (the `places` step: 20–32 s). A place page reads one file (45 KB gzip);
  per-dataset shards would cost up to 119 requests per page.
- Bundle (gzip -6): places 150 MB, datasets 120 MB, overlays 42 MB, core 11 MB (323 MB; the pinned v3 bundle is 307 MB).
  A typical release touches 87 % of it, so a four-part bundle saves 13 %.
- Decision: keep place files whole and one bundle; revisit at 1 GB compressed, more than weekly releases, a `places`
  step over 5 minutes, a place file over 1 MB / 150 KB gzip, or a second country (then split by country first).
- That closes the modularity plan (phases 0–8, ADRs 0059–0064).

## Wave 20 (2026-12-06/07): modularity leftovers, data candidates, analytics ideas (ADRs 0065–0069)

Owner: "implement it. go with your recommendations" (plan questions assumed; roadmap row "Wave 20"). Two launches,
13 agents in clones (20a: M1, M2, M3, D1, D2; 20b: D3, D4, D5, D6, R, A1, A2, A3).
- Modularity: `Core/` uses no module (seams `IDerivedDatasetBuilder`, `IOverlayCountBuilder`, `IPlaceFilesWriter`,
  `IPipelineModule.CheckInputs`/`SpecSources`; `ModuleBoundaryTests` allow-lists empty; ADR-0059 amended); generic
  modules take texts and registers from the pack (`StatisticsOffice`, `HeritageRegister`, …) and ids from
  `CountryIds.Of`; every `Countries/RO/` builder `IRomaniaSpecific`; live layer `ro-usgs-earthquakes` (old id kept);
  contract v4 amended before release (ADR-0065): examples per language (3D tab −17.8 kB gzip), no catalog `featured`.
- Data: local budgets 2015–2023 from MDLPA's dpfbl page (17 datasets now 1999–2024, no gap; licence not stated, O16);
  `ro-city-transit` 17 → 28 feeds (UATs 172 → 283); `ro-performing-institutions-uat` (ART103B/D),
  `ro-school-labs-gyms-county` (SCL106B/107B), `ro-graduates-county` and `-form-county` (SCL109B, `tempo-county`
  `fixed`), `ro-minimum-income-monthly`/`-county`/`-per-1000` (ANPIS VMG, module `Anpis`), `ro-ran-sites-uat` and
  `-per-100km2`; overlays `ro-wastewater-agglomerations` (2,978), `ro-ran-archaeological-sites` (926 of 27,502 sites
  have positions; CC BY-SA 4.0), `ro-cnair-main-roads` (299 sections, module `Cnair`). ADR-0068 (NetCDF) and ADR-0069
  (CORINE) proposed, nothing built.
- Analytics: Gaps tab (CV, Gini, Lorenz, fifths, "did the places behind catch up?" with ρ and partial ρ;
  [web-gaps](../../ai_docs/web-gaps.md)); correlation matrix (≤ 12 indicators, ρ and n, `links.json` marks); Groups PNG;
  twins (ADR-0066: `Products/Twins`, `twins/RO/<level>.json`, place-page section "Places that started alike").
  Gaps links checked on published data, for future examples (no content kind yet): `tab=gaps&gapind=ro-gdp-nuts3/
  gdp_per_inhabitant&gaplevel=nuts3&gapcatch=1&gapchange=diff`; `…ro-local-budget-per-capita/own_revenue_per_capita&gaplevel=lau
  &gapcatch=1&gapchange=pct`; `…ro-registered-unemployment/unemployment_rate&gaplevel=nuts3&gapcatch=1`; `…ro-gdp-nuts3/gdp_total&gaplevel=nuts3`.
- Main session: merges (5 conflicts by hand: analytics page and URL state, `01-data-sources.md`), former ids for
  `gapind` and `mind` (`listBeforeSlash`), the municipal twins basis without employees per 1,000, a stale budget caveat,
  the global-search e2e locator, performance budgets re-measured (catalog +6 %, build report +694 kB on the datasets
  page; God's Eye kept at the larger run). D6 stalled ~12 h on its own wait loops; resumed.
- Builds: after 20a a full build (every step reran): 231 steps, only the 3 new ones differ in status or issue counts;
  after 20b: 241 steps (141 published, 100 partial, 0 failed), only the 10 new steps and the expected budget/GTFS issue
  counts differ. Catalog: 208 datasets, 1,748 indicators, 21 overlays, 86 sources. 20a gate: .NET 1837, web 1406, e2e
  desktop 253 + 2 skipped, timing 27.
- Final gate (2026-12-07): `./build-test.sh` .NET 1885/1885, web 207 files / 1450 tests, e2e 3 failures (place-page axe
  timeout under load, global-search locator bug, datasets data budget); after the locator fix and re-measured budgets
  the e2e rerun gave desktop 264 passed (2 skipped), timing 27 passed.

## Wave 21 (2026-12-07): turnout checks, neutrality leftovers, Gaps examples, climate grids (ADRs 0068, 0070)

Owner: "do wave 21" (plan questions assumed; roadmap row "Wave 21"). One launch, 5 agents in clones (K, N, G, C, L).
- Checks (K): code builders declare checks through `IDeclaresChecks`, run by `SpecChecks` after the builder (ADR-0055
  amendment); the five `ro-turnout-*` datasets declare `range` 0–100 (warning): 330 rows above 100 % reported per
  election year with the 10 highest places (59 / 103 / 27 / 87 / 54, max 233.04), values unchanged; the four that were
  published are now partial. Catalog note: cause not stated by the source (roaep.ro behind reCAPTCHA); the unsourced
  "students, holiday places" text removed. `gtfs-static` and `points` have `checks` blocks (points: `range` over number
  properties, run in the overlay step); `ro-wastewater-agglomerations` `secondary` (−24.31…1.2) not declared.
- Neutrality (N): `LevelSums.Derive` names the totals' source (`StatisticsOffice`); `NotYetNeutral` removed; an overlay
  builder may skip (`OverlaySkippedException`, info issue): Wikidata without a register (`wikidata.no-register`); the
  `wikidata` source is "Wikidata heritage-register codes".
- Gaps examples (G): `GapsExample`, the optional `gaps` member of `content/<CC>.examples.<lang>.json` (ADR-0070, the
  first additive member within released v4), `Countries/RO/Content/gaps.json` (the four wave 20 links), a gallery and
  "What to look for" on the Gaps tab; examples files +3.2 / +3.4 kB raw, Gaps chunk +2.3 kB gzip.
- Climate (C, ADR-0068 Accepted): PureHDF 2.2.0 (MIT) read the spike year (5.3 s for 3 files, 113 MB); `ro-climate-uat`
  (modelled, "ANM 1 km", 5 indicators, 1961–2025, 1,047,800 values, 40 MB in 65 yearly files) from 195 grid files
  (7.7 GiB); first reduction 471 s, a rebuild reads the per-file cache (3.6 s). 2023 changes the grid and the
  observation day (notes, no series break yet); 393 partial cell-years left out (warning).
- CORINE (L): the EEA services still answered 503 (ADR-0069 line); nothing built.
- Main session: ADR-0070; merges N → K → G → C → L (one conflict by hand: `OverlayStep`, N's skip then K's checks);
  schema and types regenerated; doc lines. Full build of the merged tree: 242 steps (137 published, 105 partial,
  0 failed), 1,344 s, peak 2.75 GB; against wave 20 only the climate step, the turnout warnings and the flood analysis
  (recomputed: new cache key) differ. Catalog 209 datasets, 1,753 indicators, 21 overlays, 87 sources; data 2.0 GB.
- Final gate (2026-12-07): `./build-test.sh` .NET 1922/1922, web 209 files / 1461 tests, e2e desktop 265 passed
  (2 skipped) + 1 failure, timing 25 + 2 failures; the three failing specs pass alone (desktop 19/19, timing 12/12):
  load flakes (a 60 s wait in `global-search.spec.ts:93`; 404s from the static server while `dist` was rewritten).
- Data release (owner's word, 2026-12-07): `data-2026-12-07T15-38-37Z` (5,174 files, 346 MB archive, checked by
  unpacking it byte-identical to the local data), pointer `data-bundle.json` updated (committed by the owner in `327d5f2`).

## Wave 22 (2026-12-07): build speed, a tiered e2e gate, data notes, weighted Gaps (ADRs 0071, 0072)

Owner: "find a solution not to build the whole thing e2e anymore or jump over some steps (for example the floods, etc),
it just takes too long"; "do wave 22" (plan questions assumed; roadmap row "Wave 22"). 4 agents in clones (P, Q, E, W).
- Pipeline (P, ADR-0071): the flood analysis and the climate reduction are keyed by `AnalysisVersion` + their own files
  + the versions of the packages they use (+ inputs, geography, UAT polygons), guarded by golden tests; `StepCode`
  hashes C# without whole-line comments and blank lines (MSBuild inline task, no package); `build --keep <ids>`
  (`build.kept-by-request`, refused by `pack.sh`); `--dry-run` shows the code check. A doc comment in `Core/` now reruns
  nothing (was 240 steps + the flood analysis); a package line or a `Core/Geography` edit reuse both caches.
- e2e (E, ADR-0072): `./build-test.sh` = 16 `@smoke` tests + the specs affected since `--base` (data since the last
  passing run, through `changelog.json` and a stamp), `--full` before a release (`pack.sh` reminds); the 78 correlation
  examples checked by a unit test over `public/data`; axe scoped to each spec's part (`audit(page, …parts)`); a `dist`
  write lock; the global-search race fixed. Full desktop 837 → 615 s alone; default 25 s (no change), 263 s (one file).
- Data (Q): `ro-climate-uat` 2023 series break (`grid_and_day_changed`, 16,120 values); check issues name repeated places
  with their parent; the turnout note quotes what Law 208/2015 art. 84–85 allow (not a cause); wastewater `secondary`
  note; CORINE still 503.
- Gaps (W): "Weight by population" (`gapw=1`, rates only): Gini, CV, mean and Lorenz weighted by the catalog's
  population of the same year; fifths, ratio and gap per place; county GDP per inhabitant Gini 0.259 (2012) → 0.283 (2024).
- Main session: ADR-0070 accepted; merges P → Q → W → E (no conflicts); `run-locked.sh` makes pipeline and e2e runs
  exclusive after an e2e run beside the flood pipeline swapped 9 GB (the owner approved stopping it); the `pack.sh`
  e2e reminder. Full build 621 s (wave 21: 1,344 s; flood and climate from cache), 242 steps, 0 failed.
- Final gate (2026-12-07): `./build-test.sh --full` 952 s (wave 21: 1,217 s): .NET 1941/1941, web 211 files / 1477
  tests, e2e desktop 268 passed (2 skipped) in 11.8 min, timing 27 in 2.2 min, no failures.

## Wave A (2026-12-07): God's Eye as a console (ADR-0073)

Owner: a brainstorm on making God's Eye resemble gods-eye-view (MIT) "without the fancy graphics", then "do wave A,
don't do e2e tests, they take too long" (plan questions assumed; roadmap row "Wave A"). 5 agents in clones (A1–A5).
UI only: no pipeline or data change. Concepts: `ai_docs/gods-eye-console.md`.
- Phase 0 (main session): map outputs `boundsChanged`, `pointerMoved`; `shared/map/in-view.ts`; `GodsEyeViewport`
  (layers drawn, box, pointer, counts in view; tiled layers uncounted, never 0); stub slots; 5 translation areas.
- A1 view summary (right column while nothing is selected: places, highest/lowest 3, layers "N of M", live events in
  view; folds); A2 overlay switches grouped by catalog category with "N in view" per row, live rows too; A3 status
  strip (pointer, zoom, templated readout, live answers, "Data built"); A4 nearby from a selected point (5–100 km,
  everywhere), a listed point opens its card; A5 command box (`Ctrl+K` or `/`, fixed rules in the build's language),
  page keys `[` `]` `T` `/`, coordinates and `geo:` in the search.
- Main session: merges A4 → A3 → A2 → A1 → A5 (no conflicts); a tiled point's pick carries its drawn position (a FIRMS
  fire lists nearby hospitals); "go to" coordinates then selects the place the map draws there (municipalities are
  tiled); one Romanian term for "in view" ("în zona vizibilă"); the command box's CDK focus trap replaced by a
  10-line Tab wrap, as the CDK code had joined the first download (+8.9 kB): initial bundle back to 698.48 kB, as
  before the wave (the 695 kB warning predates it).
- Final gate (2026-12-07): `./build-test.sh --skip-e2e` (owner: no e2e): .NET 1941/1941; web 223 files / 1586
  tests; format, lint, translations clean. Not opened in a browser; no e2e run.

## Wave B (2026-12-07): God's Eye time, scheduled city transit, following a vehicle (ADR-0074)

Owner: "you have my go" for waves B then C, chained; following a vehicle with smooth animation (none under reduced
motion); skip e2e; all 28 city GTFS feeds drawn, those without a stated licence credited "licence not stated"
(overturns wave 17's "counts only"). 5 agents in clones (B1–B5). Concepts: `ai_docs/gods-eye-time.md`.
- Phase 0 (main session): transit records and two schemas, `CountryInfo.transit`, data source methods, fixture; the
  shared clock gets `play`/`pause`/`advance` and `stepped`; `ScheduledVehicle`; stubs and 4 translation areas.
- B1 pipeline step `transit`: 28 feed files + index, 170,484 of 173,415 trips (left out and reported: 2,805 TPBI trips
  with blank times, 56 frequency trips, 51 one-stop trips, 19 with no day), 45.8 MB raw / 4.66 MB gzip, no split needed;
  3 trips hand-checked against `stop_times.txt`. B2 city transit on the map (loaded per city in view, 0.73 ms per tick
  for 50k trips). B3 timeline bar (period, scheduled clock with Play ×60/×300, live window; moved out of the panel).
  B4 Events tab in the view summary. B5 clickable trains and city vehicles, vehicle card, Follow, trail.
- Main session: merges B4 → B5 → B2 → B3 → B1 (no conflicts); trail layer wired into the viewport; a picked city
  vehicle looked up alone (not the whole list each tick); translated mode on the card; the view summary labels city
  transit; 2 stale translation units removed.
- Final gate (2026-12-07): `./build-test.sh --skip-e2e`: .NET 1980/1980; web 234 files / 1653 tests; format, lint,
  translations clean; initial bundle 698.88 kB. Not opened in a browser; no e2e run.

## Wave C (2026-12-08): God's Eye area and analyst (ADR-0075)

Chained after wave B (owner: "B, then C", skip e2e). 5 agents in clones (C1–C5). Concepts: `ai_docs/gods-eye-analyst.md`.
- Phase 0 (main session): `GodsEyeArea` and `GodsEyePins` stubs and their four components placed; link `area`, `pins`;
  the map's `drawing` / `mapClicked`; the feature card's `pin`; 4 translation areas; ADR-0075.
- C1 drawing tools (circle, polygon, measure; keyboard path) and the area report (counts inside, places wholly/partly
  inside, additive totals, live events; 3,200 places × 200 corners in 6–35 ms). C2 watch list (`pins=`, cap 20).
  C3 fixed-grammar questions in the command box (count, top/bottom, value, nearest, compare) and draw/measure/pin
  commands. C4 search index (step `search-index`, 37,042 named features in 11 overlays, 834 kB gzip; OSM pharmacies,
  fuel and hospitals left out for person names) and feature search in God's Eye. C5 research note 12 (keyless live
  sources: EMSC and Open-Meteo browser-direct; ANM warnings and Copernicus EMS need a proxy or snapshot).
- Main session: merges C5 → C2 → C4 → C3 → C1 (no conflicts); schemas and types regenerated; search index built;
  ADR-0075 aligned with the area totals built (indicators that add up, not a grid).
- Final gate (2026-12-08): `./build-test.sh --skip-e2e`: .NET 1989/1989; web 246 files / 1763 tests; format, lint,
  translations clean; initial bundle 699.15 kB. Not opened in a browser; no e2e run.

## Owner answers to waves B and C (2026-12-08)

- "Interpolate the metro": the `transit` step now interpolates blank station times between timed calls whether or not
  the feed marks them `timepoint=0` (`transit.interpolated-unmarked`, 2,620 TPBI metro trips). TPBI's M4 has timed
  ends 1 minute to 10 hours apart: trips whose times give under 5 or over 150 km/h are left out and reported
  (`transit.trip-implausible-speed`, 185). 173,104 trips, 46.5 MB raw / 4.75 MB gzip. ADR-0074 amended.
- OSM pharmacies, fuel/charging and hospitals stay out of the search index; area totals for every `sum` indicator stay
  (ADR-0075 notes both).
- EMSC earthquakes as a second live layer (`ro-emsc-earthquakes`, never merged with USGS; source `emsc-seismicportal`,
  CC BY 4.0): EMSC adapter, a `{start}` URL token filled in per request (ADR-0050 amendment), e2e stub per feed kind
  (not run). Open-Meteo, satellite passes, ANM warnings and Copernicus EMS skipped for now (owner).

## Public-information credits (2026-12-08)

- An INS statistician confirmed by phone that TEMPO and other Romanian public-institution data are free to use with the
  source given and the data unaltered (Research 06). The credits of `aep-prezenta`, `mdlpa-local-budgets-site` and
  `gtfs-tpbi` add "public information, reusable with credit (Law 179/2022)" (Romanian too); the licence stays "not stated" and commercial use
  "unconfirmed". The 27 datasets citing them were rebuilt. CESTRIN and SITUR were added as next-wave candidates.

## Wave 23 (2026-12-08): CESTRIN and SITUR (ADR-0076)

Owner: "start the next wave with CESTRIN and SITUR" (after INS's phone confirmation, Research 06); three agents, e2e
skipped. Both sources: "licence not stated; public information, reusable with credit (Law 179/2022)".
- R: `ro-road-programme` (225 CESTRIN sections by stage, 636 KB), `ro-road-programme-km` (25 indicators per UAT,
  county, country; in use 1,379.2 km motorway, 145.1 km expressway), `ro-road-programme-density`, scene
  `roads-being-built`. Lengths on the ellipsoid; a road drawn twice in one stage counted once; opening-year texts read
  only when clear, the rest reported. Hand-checked against a Python re-measure (Timiș 110.54 vs 110.37 km).
- P: four `points` overlays from CESTRIN's 2020 layers (parking 927, service areas 74, CNAIR fuel/parking 76, fuel
  493; the fuel layer moved to `BezinariiPublic`). No code.
- S: seven `ro-situr-*` datasets (accommodation 31 indicators, food service, agencies, delisted, information centres,
  ski slopes, resorts), counts only, placed by county and locality name (accommodation 32,292 of 32,394); two-source
  check `ro-accommodation-ins-situr` (42 counties, r 0.991, SITUR higher in 36).
- Merge: "Road" translated "Drum" (R) vs "Drumul" (P) stopped `catalog-texts`; aligned. Gate `./build-test.sh
  --skip-e2e`: .NET 2082/2082, web 247 files, clean. Catalog: 218 datasets, 1,834 indicators, 26 overlays, 91 sources.

## Wave 24 (2026-12-09): the business sector (ADR-0077, Research 13)

Owner: "try starting something in the business sector, onrc, companies list, numbers, statistics, map, new, old,
opened, closed companies, etc, correlations"; then "run W after merging, skip e2e", "run H too", "also fix the RawStore
content-length check". DPIA first (Research 13: counts and sums only; names, CUIs, addresses, phones never kept;
representative files never downloaded; no small-count threshold). Five agents, e2e skipped.
- T (spec files): TEMPO INT101O ×2, INT101R, INT101Y, INT102D, INT104D, INT105D/E and Eurostat `bd_hgnace2_r3`,
  `bd_size_r3` ×2 per county, ratios per 1,000.
- R (module `Onrc`): `ro-onrc-registrations` 1991–2025, `-firms-by-state` (in operation 1,799,323; removed 2,193,690),
  `-firm-age`, `-foreign-parent`, 3 ratios; 4,245,950 rows, 99.94 % of seats on a UAT.
- F (module `Mf`): MF statements 2008–2025 placed by CUI through ANAF's identification (2026, 2021 fallback):
  `ro-mf-statements` (every line I1–I20, filers, loss-making filers), `-caen` (21 sections, 2008–2024), ratios. ANAF
  could not give closures (removed taxpayers are dropped).
- H (snapshots): `ro-onrc-closures` 2014–2025 and `ro-onrc-register-stock` 2013–2026 from 14 yearly ONRC snapshots
  (7.4 GB, 83 files, OGL-ROU-1.0 to 2020-05), per 1,000 and per 100 firms (period rule `previous-year`); ONRC's 2024
  recoding of old codes followed with one key.
- W (content): link family `firms`, 12 correlation examples (90), 2 gaps examples (6), a dashboard tile, scene
  `where-firms-are-born` (7 scenes), 3 two-source checks (MF filers vs INS enterprises; Eurostat births vs ONRC
  registrations; INS staff vs MF employees).
- Main session: `RawStore` refuses a body shorter than its `Content-Length` (data.gov.ro cut a 699 MB file at 15 MB
  once) and a cached file whose size changed; `UatNameMatcher.StripForms` no longer throws on an empty name.
- Every value hand-checked by the agents against the raw files with independent scripts (Ciugud, Cluj-Napoca,
  Bucharest, Turda, Cluj county, RO 2024 turnover, Alba Iulia closures).
- Final full build: 284 steps, 151 published, 133 partial, 0 failed, 673 s, peak 2.72 GB. Gate `./build-test.sh
  --skip-e2e`: .NET 2229/2229, web 248 files / 1776 tests, clean. Catalog: 244 datasets, 2,099 indicators, 26
  overlays, 96 sources, 7 scenes; data 2.4 GB (UAT place files 897 → 987 MB). Not opened in a browser; e2e not run.


## Place page tabs and UX waves 3–5 (2026-12-09): joined-up pages (ADR-0078, ADR-0079)

Owner: tabs instead of a scrolling place page with an Overview first ("cool graphs", the map, "clickable, hyperlinks
everywhere", transition animations), then "a bit more info on the overview", then "do 1-10, split them in waves" and
"chain waves 4 and 5 automatically after merging". e2e skipped in the waves (standing choice).
- Place page (main session): tabs in the address (`?tab=`), Overview (map, at a glance, where it ranks, In numbers,
  fingerprint, neighbour bars, Over time, a card per category); place e2e specs updated and run (35 pass).
- UX wave 3: dataset page tabs and Overview; category pages `/categories/<id>` with small SVG maps
  (`shared/map/small-multiples/`); place link previews (`shared/place-preview/`); search as a command palette (⌘K).
- UX wave 4: small maps of the places inside (Around tab); side by side `?vs=<id>`; time on the Overview map; one
  shared tab bar with swipe and a phone strip; My places (pins in the browser, a dot for new data).
- UX wave 5: shared-element page transitions (`shared/ui/view-transition/`).
- Owner: the Overview category card heading opens the category page. Other choices assumed (roadmap O22).
- Gate `./build-test.sh --skip-e2e`: .NET 2229/2229, web 286 files / 2009 tests (was 251 / 1806), clean. Initial
  bundle 699.15 → 711.60 kB (cdk a11y code kept in `main` +7.4 kB, view transitions +4.1 kB; the 695 kB warning
  predates). Not opened in a browser; the new and changed e2e specs written but not run.
- Follow-ups (2026-12-10): full e2e run fixed (ADR-0078/0079 notes); a cheaper Overview map (split at 1 MiB, ADR-0009
  amendment; place page data 1,357 → 669 kB gzip); tabs built when first opened (ADR-0078 amendment; 74,849 → 3,545
  elements, ready 4.3 → 3.0 s in the budget). Gate `./build-test.sh --full` passed (e2e desktop 287 + 2 skipped).
- Data release (owner's word, 2026-12-10): `data-2026-12-10T05-35-48Z` (6,308 files, 417 MB archive, checked by
  unpacking it identical to the local data and by the uploaded file's SHA-256), pointer `data-bundle.json` updated.

## UX waves 6–7 (2026-12-10): a place among all places, what changed, swipe, breaks, find, share (ADR-0080)

- Owner: "do the first two waves only" of ten new ideas (1, 2, 4; then 3, 6, 8), wave 7 chained after wave 6.
- Wave 6: Among all places (`overview/distribution/`, beeswarm SVG on the map's value), What changed
  (`overview/changes/`, ≤ 8 moves of the cards' key values, pairs across breaks/flags/gaps counted), swipe map in
  Explore (`explore/swipe/`, two synced maps, `swipe=`/`split=`; shared map: `cameraPartner`, `controlsPosition: 'none'`).
- Wave 7: breaks, gaps and flags on every series (`shared/analytics/series-segments.ts`, `period-steps.ts`;
  sparkline moved to `shared/charts/sparkline/`); Find places `/find` (`features/find/`); share card and
  `/embed/chart` (`shared/share/`). Phase 0 moved the place header buttons to `place/header-actions/`.
- Main session: a gap only for a period the dataset publishes (15 "annual" datasets publish some years: elections
  4 of 13), and What changed takes election-to-election pairs as moves.
- Merges: 1 conflict (Overview README). Gates `./build-test.sh --skip-e2e`: wave 6 .NET 2229/2229, web 294 / 2065;
  wave 7 .NET 2229/2229, web 308 files / 2140 tests; initial bundle 711.6 → 713.7 kB. Not opened in a browser; the
  five new e2e specs written, not run. Choices assumed: roadmap O23.

## Top and bottom, saved views (2026-12-10, ADR-0080 amendment)

- Owner: "build the cheap quick wins ones" of ideas 5, 7, 9 and 10: 7 and 9 built in the main session; 5 (linked
  scatter and map) and 10 (offline) wait.
- Explore's top and bottom chart (`explore/top-bottom/`): 5 + 5 ranked places as bars, place links, slides with the
  period player, ranks moved since the period shown before.
- Saved views: "Save view" on Explore, Analytics and Find places; a dashboard section (move, rename, remove, one
  link for all that another browser can add from).
- `main` had grown 12 kB from `afterRenderEffect` and `ngModel` in lazy code; both replaced (713.73 → 713.97 kB).
- Checks: `./build-test.sh --skip-e2e` .NET 2229/2229, web 313 files / 2171 tests; browser tests desktop 300 passed,
  2 skipped, timing 27/27 (two new specs: `explore-top-bottom`, `saved-views`). Choices assumed: roadmap O24.

## Pick out places on the correlation chart (2026-12-10, ADR-0080 amendment)

- Owner: "implement idea 5". Under the 2D chart: draw a box, above/below the trend, highest fifth on X or Y; picked
  dots ringed, the rest faded; names as links, medians picked vs all; a map on demand where a click adds or removes a
  place. Off for sensitive data. Box drawn by our own overlay (ECharts' brush resets on each redraw).
- Checks: `./build-test.sh --skip-e2e` .NET 2229/2229, web 315 files / 2183 tests, initial bundle 713.97 kB (no
  change); browser tests desktop 302 passed, 2 skipped, timing 27/27 (new spec `correlation-linked`). Choices assumed: roadmap O25.

## Richer hovers (2026-12-10, ADR-0080 amendment)

- Owner: "do 1, 2 and 3". One hover card for map places and chart dots (parent, value lines, a bar between the lowest
  and highest with the reference, rank, hint; a trend on Explore's map); legend entries count their places and the
  correlation legends and colour key bring out their places or dots; on Explore the map, the ranking table and Top
  and bottom point at each other. No scroll to the row (the table is paged).
- Checks: `./build-test.sh --skip-e2e` .NET 2229/2229, web 321 files / 2202 tests, translations complete, initial
  bundle 715.54 kB (+1.57 kB: the card's global styles); browser tests desktop 304 passed, 2 skipped, 1 failed
  (`shell-nav` back to top on About, passed alone with the new `hover-cards` spec, 9/9), timing 27/27. Choices: O26.

