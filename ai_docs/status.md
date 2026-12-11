# Status (2026-12-10, after UX waves 6–7)

Current state only. Done work: `Documentation/Roadmap/history.md`. What is next and what waits for the owner:
`Documentation/Roadmap/roadmap.md`. Waves A (God's Eye console, ADR-0073), B (time and city transit, ADR-0074) and C (area and analyst, ADR-0075) are done
after wave 22; wave 23 (CESTRIN and SITUR, ADR-0076) and wave 24 (the business sector, ADR-0077, [business-registers](business-registers.md))
are done; the place page tabs (ADR-0078) and UX waves 3–5 (ADR-0079: dataset Overview, category pages, previews,
search palette, inside maps, side by side, time on the map, phone layout, My places, page transitions) and UX waves
6–7 (ADR-0080: among all places, what changed, swipe map, breaks and gaps on every series, Find places, share card
and `/embed/chart`) are done, then Explore's top and bottom chart, saved views, picking out places on the correlation chart and richer hovers (hover cards, legend counts, two-way hover; ADR-0080 amendments); nothing is running.

## Snapshot

- Pipeline: .NET 10 console in modules (ADR-0059, [modules](modules.md)): `Core/`, `Sources/<Provider>/`, `Products/`,
  `Countries/RO/` (the pack, ADR-0032; generic code names no country and takes its words from the pack; `Core/` uses
  no module); spec files of registered kinds (ADR-0031/0060,
  [spec-kinds](spec-kinds.md); `table` and `points` need no code, ADR-0061) with declared checks (ADR-0055; code builders
  through `IDeclaresChecks`); sources as `*.source.json`; JSON Schemas → generated TS
  (ADR-0033); a plain `build` skips unchanged steps, and the code hash is per module and ignores
  whole-line comments (ADR-0038/0059/0071); `build --keep <ids>` for local work (`pack.sh` refuses it).
- Data (`src/UI/public/data`, 2.4 GB; a bundle outside git, ADR-0039): 244 datasets, 2,099 indicators, 26 overlays, 96 sources, 7 scenes (wave 24: ONRC
  register, closures and stock from yearly snapshots, MF statements placed by ANAF seats, INS/Eurostat business tables; wave 23: CESTRIN road programme and roadside points,
  SITUR registers; 28 city GTFS feeds; ANM climate grids 1961–2025, ADR-0068); levels country, 8 regions, 42 counties,
  3,181 UATs; place files (ADR-0037); `changelog.json`; `checks.json`; `links.json` (ADR-0058); `twins/RO/<level>.json`
  (ADR-0066); `content/RO.json` + `RO.examples.{en,ro}.json` (ADR-0065; optional `gaps`, ADR-0070); `representation/RO.json` (deputies and
  senators 2008–2024: the only named people); `timetables/RO.json`; `transit/RO/` (28 city feeds' scheduled trips, 46.5 MB raw / 4.75 MB gzip; wave B); `search/RO/features.json` (37,042
  named overlay features, 834 kB gzip; wave C); two live layers (`ro-usgs-earthquakes`, `ro-emsc-earthquakes`, browser-direct).
- Pages: Dashboard, Explore, God's Eye (scenes, overlays by year, lines, live earthquakes, scheduled trains, points
  nearby; wave A console: view summary, counts in view, status strip, command box, nearby from a point; wave B: timeline bar,
  event feed, scheduled city transit, following a vehicle; wave C: area report, measure, watch list, questions in the
  command box, feature search), Datasets (tabs with an Overview), category pages, place pages (tabs with an Overview: map, key values, where it ranks, ADR-0078; twins; side by side; inside maps), My places on the dashboard, Analytics (compare and ranks, correlation 2D/3D with the residual map,
  paradox check and matrix, 90 examples in 10 themes, Groups, Links found, Gaps with 6 examples and population weighting), About, Data operations;
  search palette in the shell (⌘K); place previews on hover; page transitions; `/embed/map`.
- Cross-cutting: every view in the URL; keyboard maps; WCAG 2.2 AA by axe; dark mode; English and Romanian builds.

## Last verified

2026-12-10, after picking out places on the correlation chart (ADR-0080 amendment): `./build-test.sh --skip-e2e`
passed: .NET 2229/2229; web 315 files / 2183 tests; format, lint, e2e types, translations clean; initial bundle
713.97 kB. Browser tests (the affected run took the whole suite): desktop 302 passed, 2 skipped; timing 27/27.

2026-12-10, after top and bottom and saved views (ADR-0080 amendment): `./build-test.sh --skip-e2e` passed: .NET
2229/2229; web 313 files / 2171 tests; format, lint, e2e types, translations clean; initial bundle 713.97 kB. Browser
tests (the affected run took the whole suite): desktop 300 passed, 2 skipped; timing 27/27.

2026-12-10, after UX wave 7: `./build-test.sh --skip-e2e` passed: .NET 2229/2229; web 308 files / 2140 tests;
format, lint, e2e types, translations clean; initial bundle 713.73 kB (695 kB warning). Full e2e the same day:
desktop 297 passed + 1 failed (place-distribution, fixed by restoring the scroll after axe; the 7 specs it touches
then 17/17), timing 27/27; budget remeasured (`e2e-specs.md`).

2026-12-09, after wave 24 (all five agents merged; RawStore short-body check; `StripForms` empty-name fix): full plain
build 284 steps, 151 published, 133 partial, 0 failed, 673 s, peak 2.72 GB; `./build-test.sh --skip-e2e` passed:
.NET 2229/2229; web 248 files / 1776 tests; format, lint, e2e types, translations clean; initial bundle 699.15 kB (the
695 kB warning predates the wave). Alba Iulia closures 2023 = 552 in the main tree (H's hand-check). Not opened in a
browser; e2e not run.

2026-12-09, e2e type check in the gate (`build-test.sh` step 4: `tsc -p e2e/tsconfig.json`; `TIMING` in
`e2e/projects.mjs`; e2e `tsc` errors in pages and city-transit fixed): `./build-test.sh --skip-e2e` passed: .NET
2082/2082; web 248 files; format, lint, e2e types, schema, translations clean. e2e not run in the gate (the three
touched specs passed alone, 18 tests).

2026-12-09, axe scoped by part in `dark-mode` (place page) and `change-map` (God's Eye dossier) (ADR-0072
amendment): full desktop e2e 269 passed, 2 skipped, 0 failed in 10.1 min (same dist). Alone: dark place page
30 → 20 s, change-map God's Eye 35 → 16 s; 4 parallel copies each all pass. Timing project not rerun (no change).

2026-12-08, e2e after commit `6e1f4ed` (dist of 22:01, no app change since): full desktop 268 passed, 1 failed, 2
skipped (11.1 min); timing 27 passed (2.2 min). The 13 God's Eye failures from waves A–C are gone (fixed in the specs
of `d0b4970` and `6e1f4ed`). The one failure is `dark-mode` "a place page passes axe in dark" (60 s timeout under
load; passes alone in 30 s; a God's Eye `change-map` test did the same once). Not opened in a browser.

2026-12-08, after wave 23: `build --only` of the CESTRIN and SITUR ids (+ places, links, search index, checks);
`./build-test.sh --skip-e2e`: .NET 2082/2082; web 247 files; format, lint, translations clean. Not opened in a
browser; e2e not run. The full run before the wave (credit change) had 13 God's Eye e2e failures from waves A–C
(stale selectors); fixed since (entry above).

2026-12-08, EMSC live layer (owner): catalog rebuilt (two live layers); `./build-test.sh --skip-e2e`: .NET
1993/1993; web 247 files; clean. The translation cache (`TextTranslations`) is now thread-safe: parallel tests broke
it once. Not opened in a browser; e2e not run (the live stub now answers per feed kind).

2026-12-08, metro interpolated (owner): `build --only transit` (28 feeds, 173,104 trips, partial: 38 issues;
2,620 TPBI metro trips interpolated, 185 M4 left out); `./build-test.sh --skip-e2e`: .NET 1990/1990; web
1763 tests; clean. Not opened in a browser; e2e not run.

2026-12-08, after wave C: `build --only search-index` (37,042 features, 17 issues); `./build-test.sh --skip-e2e`:
.NET 1989/1989; web 246 files / 1763 tests; format, lint, translations (2154) clean; initial bundle 699.15 kB. Not
opened in a browser; e2e not run. The next plain build reruns every step (`CountryInfo` and `ICountryPack` changed).

2026-12-07, after wave B: `build --only ro-city-transit,transit` (28 feeds, 170,484 trips, partial: 38 issues);
`./build-test.sh --skip-e2e` (owner: no e2e): .NET 1980/1980; web 234 files / 1653 tests; format, lint, translations
clean; initial bundle 698.88 kB (the 695 kB warning predates the waves). Not opened in a browser; e2e not run.

2026-12-07, after wave A (UI only, no data change): `./build-test.sh --skip-e2e` (owner: no e2e): .NET 1941/1941;
web 223 files / 1586 tests; initial bundle 698.48 kB, as before the wave (the 695 kB warning predates it). Not opened in a browser; e2e not run.

2026-12-07, after wave 22:
- Full build of the merged tree: 242 steps (137 published, 105 partial, 0 failed), **621 s** (wave 21: 1,344 s), peak
  2.66 GB; flood analysis and climate from their caches; against the wave 22 base only the climate 2023 break flag,
  parent names in check issues and cache lines differ.
- `./build-test.sh --full` 952 s (wave 21: 1,217 s): .NET 1941/1941; web 211 files / 1477 tests; e2e desktop 268
  passed (2 skipped) in 11.8 min, timing 27 passed in 2.2 min; no failures. The default tier (smoke + affected,
  ADR-0072) took 25 s with no change and 263 s for one Analytics file (agent E, measured alone).

## Known issues

- Build and size:
  - the pinned bundle is `data-2026-12-10T05-35-48Z` (released 2026-12-10 after waves 22–24 and the 1 MiB split; the
    local data matches it). A new data version needs `tools/data/pack.sh`, a release on `FrunzaDan/locatrix` and a pointer bump
    (`tools/data/README.md`);
  - a change in a module reruns that module's steps and its users' (`Uses`); a change in `Core/` or the pack reruns
    every step once (621 s with the caches); the flood analysis and the climate reduction recompute only for their
    own code, packages, inputs or geography (`AnalysisVersion` + golden tests, ADR-0071) or `--refresh` (~12 min);
  - the keep check does not read kept yearly files (a truncated one is caught only by the `PublishedData` test);
  - `RunMemo` keeps the UAT polygons (~470 MB) until memory is short; `--changed` does not notice code changes;
  - `CatalogLocaliserTests` and `Every_ratio_input_is_a_published_indicator` read the published catalog: a new dataset
    or text fails them until the data is rebuilt;
  - the 3D tab's echarts-gl chunk is ~450 kB compressed (ADR-0028); the build report is ~5.7 MB.
- Sources (all in the build report): TEMPO's pivot can hang or answer empty (R-01); local budgets 2015–2023 come from
  a page with no stated licence (O16; Buzău communes 2018–2019 expenditure total 0, reported); 647
  old UAT names unmatched (kept in totals); CNAS income and Bac 2015 session 2 not published; European 2009 turnout
  file cut at 16,384 rows; SEAP places 21–45 % of a year's lei on UATs; POIM's 228 multi-county projects not spread;
  persons convicted partial; rail positions from a 2024-12-28 exporter commit, 7 stations flagged.
- Wave 18 TEMPO tables are partial on strict nuts3 coverage checks (sparse levels; spectators ~105 localities); one
  locality (Cernele, Dolj, 1992–1995) unmatched, kept in totals. The R&D 3 % target leaves almost every region red.
- Declared checks (wave 17): 42 warnings in 13 datasets (e.g. Eurostat regions rounded in 2001–2005, R&D country ≠
  regions, arable land above total area in Târgu Frumos 1993, local-budget capital shares over 100 % in 2008).
- City GTFS: 28 feeds (26 licence not stated, Brașov ODbL and Galați CC BY 4.0 + ODbL from OSM); Sinaia, Odorhei
  and Transbus end 2026-12-30, Galați Transurb 2026-12-31 (then left out, `gtfs.expired`); Ploiești not read (calendar
  to 2080, over the 10-year limit); Oradea has 14 stops in Hungary (`geo.outside`).
- Wave 20 data: RAN positions for 3.5 % of sites (926 points; 110 in another county than the record's); CNAIR lengths
  with decimal slips (3 left out); VMG yearly only 2020–2023 (full years), monthly from 2018 with defective months;
  SCL109B 1994 forms do not add up. Locals 2008 not found (roaep.ro behind reCAPTCHA).
- Turnout above 100 % in 330 UAT rows (max 233 %): published as AEP gives them, a `check.range` warning per dataset
  (the five `ro-turnout-*` are partial); the cause is not stated by the source (a note quotes what Law 208/2015
  art. 84 and 85 allow, not a cause); repeated names carry their county ("Cireșu (Mehedinți)").
- Climate (`ro-climate-uat`, modelled): ANM changed the grid and the observation day in 2023 (series-break flag
  `grid_and_day_changed` on all 16,120 values of 2023); 393 cell-years with values on some days only left out
  (warning); 2026 left out until complete. `ro-wastewater-agglomerations` `secondary` −24.31…1.2: a note, as published.
- e2e: the full desktop suite is 615 s alone (target 480 s not met; next: timetable, place-page, dark-mode, live,
  nearby); the place page's whole-page axe takes 40–60 s per run.
- Wave 19: links:
  counties have no within check (their parent is the country); a straight trend can predict impossible values (shown as
  computed), and the residual table prints "%" for percentage points; God's Eye loads 50 or 56 requests run to run
  (budgets from the larger).
- Data notes: population by domicile includes emigrants; UAT areas differ from INS's land fund by a median 0.46 %;
  OSM coverage is uneven; development-region boundaries are Locatrix's unions of counties.
- Map and UI:
  - small UATs vanish below zoom 4; the v4 sprite lacks `townhall`; offline MapLibre logs a style-diff warning once;
  - File > Print (not Ctrl+P) before `checks.json` loads may print a place page without "Two sources";
  - image downloads' CORS notice untested on a real basemap host;
  - "Show departures" shows for every place (it says what it loads, and when there is no station; a station-place index
    would hide it); the "Points nearby" checkboxes show no size (overlays publish none); the live layer is often empty.
- UX wave 2: `shell.component.scss` is 8.85 kB (budget warning 6 kB); the 3D quarter turn uses echarts-gl private
  members (no turn if they change); the "Recently changed" dot and relative dates use the browser clock.
- e2e under full parallel load: long axe runs on big pages (place pages, the live dossier) can pass 60 s; they pass
  alone in 30–50 s (`dark-mode` place page and `change-map` God's Eye now audit parts, 2026-12-09) (the same before and after the M3 splits). Place pages have ~47.5k elements, mostly source chips.
- Hosting: no host chosen (O8); only the `_headers` sample was run (locally); `E2E_BASE_URL` untested.
- Business (wave 24, [business-registers](business-registers.md)): seat ≠ place of activity (Bucharest, Ilfov, county
  seats inflated); MF filers missing from ANAF's file count nationally only (46 % of 2008 filers, 0.2 % of 2024
  turnover); MF 2025 still filling (918,333 filers) and used by Links found as MF's latest period; MF 2025 has no CAEN
  sections; closures follow registration codes (a move to another county counts as a closure) over intervals of
  309–394 days in 2020, 2022, 2024, 2025; per-1,000 ratios have no region values; INT105D/E county values often `c`
  (confidential); ONRC's newest package is picked only with `--refresh` (the CKAN search is cached); `data/raw` grew by
  ~10 GB (ONRC snapshots 8.1 GB, ANAF 1.2 GB, MF 1.3 GB).
- Downloads: `RawStore` refuses a body shorter than `Content-Length`; a chunked body cut at a line end still passes
  (big text readers also require a final line break).
- The IGSU flood package expires 2027-02-24: builds warn from 2026-12-26 and fail after. Checked 2026-12-07: data.gov.ro
  `zone-de-risc-natural` still has only the 2025-03-25 `NZ.gdb.zip` (the one cached; package metadata touched
  2026-11-27), so there is no newer edition to take yet.
