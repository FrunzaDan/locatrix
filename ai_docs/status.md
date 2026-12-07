# Status (2026-12-07, after wave 21)

Current state only. Done work: `Documentation/Roadmap/history.md`. What is next and what waits for the owner:
`Documentation/Roadmap/roadmap.md`. Wave 21 is done (ADRs 0068 accepted, 0070); nothing is running.

## Snapshot

- Pipeline: .NET 10 console in modules (ADR-0059, [modules](modules.md)): `Core/`, `Sources/<Provider>/`, `Products/`,
  `Countries/RO/` (the pack, ADR-0032; generic code names no country and takes its words from the pack; `Core/` uses
  no module); spec files of registered kinds (ADR-0031/0060,
  [spec-kinds](spec-kinds.md); `table` and `points` need no code, ADR-0061) with declared checks (ADR-0055; code builders
  through `IDeclaresChecks`); sources as `*.source.json`; JSON Schemas → generated TS
  (ADR-0033); a plain `build` skips unchanged steps, and the code hash is per module (ADR-0038/0059).
- Data (`src/UI/public/data`, 2.0 GB, 5,174 files; a bundle outside git, ADR-0039): 209 datasets (112 published, 97
  partial), 1,753 indicators, 21 overlays, 87 sources (28 city GTFS feeds; ANM climate grids 1961–2025, ADR-0068); levels country, 8 regions, 42 counties,
  3,181 UATs; place files (ADR-0037); `changelog.json`; `checks.json`; `links.json` (ADR-0058); `twins/RO/<level>.json`
  (ADR-0066); `content/RO.json` + `RO.examples.{en,ro}.json` (ADR-0065; optional `gaps`, ADR-0070); `representation/RO.json` (deputies and
  senators 2008–2024: the only named people); `timetables/RO.json`; one live layer (`ro-usgs-earthquakes`, browser-direct).
- Pages: Dashboard, Explore, God's Eye (scenes, overlays by year, lines, live earthquakes, scheduled trains, points
  nearby), Datasets, place pages (with twins), Analytics (compare and ranks, correlation 2D/3D with the residual map,
  paradox check and matrix, 78 examples in 10 themes, Groups, Links found, Gaps with 4 examples), About, Data operations;
  search in the shell; `/embed/map`.
- Cross-cutting: every view in the URL; keyboard maps; WCAG 2.2 AA by axe; dark mode; English and Romanian builds.

## Last verified

2026-12-07, after wave 21:
- Full build of the merged tree: 242 steps (137 published, 105 partial, 0 failed), 1,344 s, peak 2.75 GB; against
  wave 20 only `ro-climate-uat` (new), the five turnout `check.range` warnings and the recomputed flood analysis differ.
- `./build-test.sh`: .NET 1922/1922; web 209 files / 1461 tests; e2e desktop 265 passed (2 skipped) + 1 failure, timing
  25 + 2 failures; the three pass alone (desktop 19/19, timing 12/12): load flakes (`global-search.spec.ts:93` waits
  60 s for `.search-slot`; the timing run got 404s from the static server while `dist` was rewritten).

## Known issues

- Build and size:
  - the pinned bundle is `data-2026-12-07T15-38-37Z` (contract v4 with the optional `gaps`, released 2026-12-07 after
    wave 21; equal to the local data; the pointer is not committed yet). A new data version needs `tools/data/pack.sh`, a release on `FrunzaDan/locatrix` and a pointer bump
    (`tools/data/README.md`);
  - a change in a module reruns that module's steps and its users' (`Uses`); a change in `Core/` or the pack reruns
    every step once; `--refresh` recomputes floods (~12 min);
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
  (the five `ro-turnout-*` are partial); the cause is not stated by the source; names without the county are ambiguous.
- Climate (`ro-climate-uat`, modelled): ANM changed the grid and the observation day in 2023 (notes, no series-break
  flag); 393 cell-years with values on some days only left out (warning); 2026 left out until complete.
- Wave 19: links:
  counties have no within check (their parent is the country); a straight trend can predict impossible values (shown as
  computed), and the residual table prints "%" for percentage points; God's Eye loads 50 or 56 requests run to run
  (budgets from the larger); `npx tsc -p e2e/tsconfig.json` fails in `city-transit.spec.ts` (before the wave).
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
  alone in 43–50 s (the same before and after the M3 splits). Place pages have ~47.5k elements, mostly source chips.
- Hosting: no host chosen (O8); only the `_headers` sample was run (locally); `E2E_BASE_URL` untested.
- The IGSU flood package expires 2027-02-24: builds warn from 2026-12-26 and fail after. Checked 2026-12-07: data.gov.ro
  `zone-de-risc-natural` still has only the 2025-03-25 `NZ.gdb.zip` (the one cached; package metadata touched
  2026-11-27), so there is no newer edition to take yet.
