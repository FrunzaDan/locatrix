# Status (2026-12-05, after wave 16 and the audit fix wave)

Current state only. Done work: `Documentation/Roadmap/history.md`. What is next and what waits for the owner:
`Documentation/Roadmap/roadmap.md`. Wave 17 is prepared, not launched: `Documentation/Roadmap/agent-plan-2026-12-05b.md`.

## Snapshot

- Pipeline: .NET 10 console, spec files for known kinds (ADR-0031), country pack `Countries/RO` (ADR-0032), JSON
  Schemas → generated TS (ADR-0033); a plain `build` skips unchanged steps (ADR-0038).
- Data (`src/UI/public/data`, 1.8 GB, 4,892 files; a bundle outside git, ADR-0039, pinned by `data-bundle.json`):
  192 datasets, 1,427 indicators, 17 overlays, 53 sources; levels country, 8 regions, 42 counties, 3,181 UATs; place files per place (ADR-0037);
  `changelog.json`; `checks.json`; `representation/RO.json` (deputies 2008–2024, Senate 2024: the only
  named people); `timetables/RO.json`; one live layer (USGS earthquakes, browser-direct).
- Pages: Dashboard, Explore, God's Eye (scenes, overlays by year, line layers, live earthquakes, scheduled trains), Datasets, place pages `/places/<id>`,
  Analytics (compare, correlation 2D/3D, templates), About, Data operations; search in the shell; `/embed/map`.
- Cross-cutting: every view in the URL; keyboard maps; WCAG 2.2 AA by axe; dark mode; English and Romanian builds.

## Last verified

- 2026-12-05, end of the audit fix wave (21 audit findings; `history.md`): `./build-test.sh` green (exit 0, 542 s):
  .NET 1459/1459, web 128 files (1012 tests), i18n 1421/1421, e2e 203 passed, 2 skipped; bundle initial 643.10 kB.
  A plain pipeline `build` into a copy of `public/data` (218 steps ran, 1,297 s): 0 data files differ; only
  `generatedAt` stamps and code hashes, and one new info issue (`timetables.holiday-bit`).
- Data bundle: packed (307 MB, 4,892 files) and fetched back twice, identical to `public/data` (`diff -rq`).

## Known issues

- Build and size:
  - a change in `Datasets/` or `Overlays/` reruns every source step once (~6 min with the flood cache); a change in
    the shared folders (`Pipeline/`, `Publishing/`, `Geography/`, `Tiles/`, …) rebuilds boundaries once (no longer the
    assembly MVID: a clone in another folder keeps them); `--refresh` recomputes floods (~12 min);
  - the first build after the audit fix wave recomputes the flood analysis once (~12.5 min: `FloodValidity.cs` is in
    its code hash) and reruns every step; the output equals the published data except stamps;
  - the keep check reads each kept dataset's `observations.json` and checks its listed yearly files exist, but does
    not read them: a truncated yearly file is caught only by the `PublishedData` test (writes are atomic now);
  - `RunMemo` keeps the UAT polygons (~470 MB) from `boundaries-lau` until memory is short, not to their last reader;
  - `CatalogLocaliserTests` read the published catalog, so a changed catalog text fails them until the data is rebuilt;
  - `--changed` does not notice code changes; steps sharing the local-budget cache may stay "unknown";
  - data bundle (ADR-0039): data out of git since `f2da0e2`; a new data version needs `pack.sh`, a release on
    `FrunzaDan/locatrix` and a pointer bump (`tools/data/README.md`); git history keeps the ~183 MB committed before;
  - the 3D tab's echarts-gl chunk is ~450 kB compressed (ADR-0028); the build report is ~5.7 MB.
- Sources (all in the build report):
  - TEMPO's pivot can hang or answer empty (R-01); rebuild when INS answers;
  - local budgets 2015–2023 missing; 647 old UAT names unmatched (kept in totals);
  - CNAS income tables inconsistent and Bac 2015 session 2 not one-to-one (both not published); ANOFM Sep–Dec 2018
    unused; E1a marks unsampled days −1; CERNELE unmatched in two TEMPO datasets;
  - European 2009 turnout file cut at 16,384 rows (Vâlcea, Vrancea, Bucharest missing);
  - SEAP places 21–45 % of a year's lei on UATs; POIM's 228 multi-county projects (26.76 bn lei) are not spread;
  - persons convicted is partial (Bucharest-incl.-SAI 0 for 2017–2018 vs INS's own 143/144; INS's row kept);
  - rail positions from a 2024-12-28 exporter commit; 7 stations the OSM check flags stay as placed, flagged.
- Data notes: population by domicile includes emigrants; UAT areas differ from INS's land fund by a median 0.46 %;
  OSM coverage is uneven; development-region boundaries are Locatrix's unions of counties (the credit does not say so).
- Map and UI:
  - small UATs vanish below zoom 4; the v4 sprite lacks `townhall`; offline MapLibre logs "Unable to perform style
    diff" once;
  - per inhabitant in Explore's drill-down with a county-only population shows "–" without saying why;
  - a place page printed before scrolling to "Two sources" prints without it (`checks.json` loads on scroll);
  - search's `/` does nothing until the deferred box loads; the About page finds privacy notes by words;
  - dark mode: the bivariate "both high" cell is 2.15:1; a print opened from dark may catch a chart before redraw;
  - image downloads: CORS notice untested against a real basemap host; a too-wide word can break mid-word.
- Wave 16 leftovers (wave 17 has most): Senate only for 2024 (older needs a form post); the train clock's date and
  time are not in the URL (the on/off is: `trains=1`) and departures load the 276 KB timetable on the first dossier; the timetable starts 2026-12-13 (earlier dates
  show its first day); `rail.*` issues repeat as `timetables.*`; the live layer is often empty (USGS lists mostly
  strong quakes outside the US) and shows other agencies' events unfiltered.
- Hosting: no host chosen (O8); only the `_headers` sample was run (locally); `E2E_BASE_URL` untested.
- The IGSU flood package expires 2027-02-24: builds warn from 2026-12-26 and fail after.
