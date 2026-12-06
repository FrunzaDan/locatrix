# Status (2026-12-06, after wave 19)

Current state only. Done work: `Documentation/Roadmap/history.md`. What is next and what waits for the owner:
`Documentation/Roadmap/roadmap.md`. No wave is running or prepared.

## Snapshot

- Pipeline: .NET 10 console, spec files for known kinds (ADR-0031, [spec-kinds](spec-kinds.md)) with declared checks
  (ADR-0055), country pack `Countries/RO` (ADR-0032), JSON Schemas → generated TS (ADR-0033); a plain `build` skips
  unchanged steps (ADR-0038).
- Data (`src/UI/public/data`, 1.8 GB, 4,979 files; a bundle outside git, ADR-0039): 199 datasets (110 published, 89
  partial), 1,633 indicators (5 with a cited EU target, 5 with a population/area concept, ADR-0057), 17 overlays, 70 sources (17 of them city GTFS feeds); levels country, 8 regions, 42
  counties, 3,181 UATs; place files (ADR-0037); `changelog.json`; `checks.json`; `links.json` (ADR-0058); `representation/RO.json` (deputies and
  senators 2008–2024: the only named people); `timetables/RO.json`; one live layer (USGS earthquakes, browser-direct).
- Pages: Dashboard, Explore, God's Eye (scenes, overlays by year, lines, live earthquakes, scheduled trains, points
  nearby), Datasets, place pages, Analytics (compare and ranks, correlation 2D/3D with the residual map and paradox check, 78 examples in 10 themes,
  Groups, Links found), About, Data operations;
  search in the shell; `/embed/map`.
- Cross-cutting: every view in the URL; keyboard maps; WCAG 2.2 AA by axe; dark mode; English and Romanian builds.

## Last verified

2026-12-06, after the wave 19 merges: .NET 1602/1602, web 178 files / 1356 tests, i18n 1975/1975, e2e timing 27
passed; e2e desktop 243 passed, 2 skipped, 5 failed under load (load average ~27–47): two links-spec assumptions and
an Analytics axe race fixed, three 60 s timeouts (live axe, two place pages) pass alone (23/23). Initial bundle 691.66
kB (164.46 kB transfer). Pipeline: `build --only links` only (no dataset rebuilt). Note: `Pipeline/` changed, so the next
plain `build` reruns every step once.

## Known issues

- Build and size:
  - the local data differs from the pinned bundle (`data-2026-12-05T06-44-53Z`): waves 17 and 18 rebuilt it. A new data
    version needs `tools/data/pack.sh`, a release on `FrunzaDan/locatrix` and a pointer bump (`tools/data/README.md`);
  - a change in `Datasets/` or `Overlays/` reruns every source step once; a change in shared folders (`Pipeline/`,
    `Publishing/`, `Geography/`, `Tiles/`, …) rebuilds boundaries once; `--refresh` recomputes floods (~12 min);
  - the keep check does not read kept yearly files (a truncated one is caught only by the `PublishedData` test);
  - `RunMemo` keeps the UAT polygons (~470 MB) until memory is short; `--changed` does not notice code changes;
  - `CatalogLocaliserTests` and `Every_ratio_input_is_a_published_indicator` read the published catalog: a new dataset
    or text fails them until the data is rebuilt;
  - the 3D tab's echarts-gl chunk is ~450 kB compressed (ADR-0028); the build report is ~5.7 MB.
- Sources (all in the build report): TEMPO's pivot can hang or answer empty (R-01); local budgets 2015–2023 missing; 647
  old UAT names unmatched (kept in totals); CNAS income and Bac 2015 session 2 not published; European 2009 turnout
  file cut at 16,384 rows; SEAP places 21–45 % of a year's lei on UATs; POIM's 228 multi-county projects not spread;
  persons convicted partial; rail positions from a 2024-12-28 exporter commit, 7 stations flagged.
- Wave 18 TEMPO tables are partial on strict nuts3 coverage checks (sparse levels; spectators ~105 localities); one
  locality (Cernele, Dolj, 1992–1995) unmatched, kept in totals. The R&D 3 % target leaves almost every region red.
- Declared checks (wave 17): 42 warnings in 13 datasets (e.g. Eurostat regions rounded in 2001–2005, R&D country ≠
  regions, arable land above total area in Târgu Frumos 1993, local-budget capital shares over 100 % in 2008).
- City GTFS: 17 feeds, licence not stated; Sinaia's calendar ends 2026-12-30 (then left out, `gtfs.expired`); Oradea
  has 14 stops in Hungary (`geo.outside`). Locals 2008 not found (roaep.ro behind reCAPTCHA).
- Wave 19: turnout above 100 % in 330 UAT rows (max 233 %), not yet named by the build report (roadmap); links:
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
  alone. Place pages have ~47.5k elements, mostly source chips.
- Hosting: no host chosen (O8); only the `_headers` sample was run (locally); `E2E_BASE_URL` untested.
- The IGSU flood package expires 2027-02-24: builds warn from 2026-12-26 and fail after.
