# Status (2026-12-21)

Current state only. Next and owner decisions: `Documentation/Roadmap/roadmap.md`. The local data no longer matches
the pinned bundle (new datasets and steps); no wave is running.

## Snapshot

- Pipeline: .NET 10 modules ([modules](modules.md)), spec files ([spec-kinds](spec-kinds.md)), kept steps by
  fingerprint. Last full plain build: 301 steps, 0 failed, 0 stale, 697 s, peak RSS 3.02 GB; a no-change plain build
  keeps 297 steps (geography and catalog texts always run).
- Data (`src/UI/public/data`, 2.7 GB, pinned bundle `data-2026-12-11T07-09-54Z`, older than the local data): 255 datasets,
  2,225 indicators, 26 overlays, 98 sources, 7 scenes; levels country, 8 regions, 42 counties, 3,181 UATs; place
  files, links, relations (ADR-0090), twins, checks, content and examples, MPs, rail timetables, 29 city GTFS feeds, a station-to-place index, feature search index,
  two live earthquake layers (browser-direct).
- Pages: Dashboard (My places, saved views), Explore, God's Eye, Datasets, category pages, place pages, Find,
  Compare (up to three places), Analytics (compare, correlation 2D/3D with computed axes and the evidence ladder, Groups, Links found, Gaps, Clusters,
  Stand-outs, Relations), About, Data
  operations, embeds, search palette.
- Cross-cutting: every view in the URL; keyboard maps; WCAG 2.2 AA by axe; dark mode; English and Romanian.

## Last verified

2026-12-21: key events on time charts with an on/off switch (ADR-0093): `./build-test.sh` passed (.NET 2761; web 375
files / 2602 tests; i18n strict; e2e 309 + 27 passed, 3 skipped; initial bundle 570.35 kB); `build --only content`
publishes 6 events; seen in a browser (place trend light/dark/phone, Compare ranks, sparklines, switch on/off and
after a reload; English only, Romanian not opened).

2026-12-17: full plain build 301 steps, 0 failed; content 308 examples, 0 issues; `./build-test.sh --skip-e2e`
passed (.NET 2751; web 374 files / 2592 tests; i18n 3131/3131; initial bundle 569.55 kB). **e2e skipped, nothing
opened in a browser**: the Relations tab, the ladder and computed axes were tested on fixtures, never on screen.

## Known issues

- Relations: `relations/RO/lau.json` 6.1 MB raw / 1.83 MB gzip (277 indicators × 3,181 places;
  nuts3 416 × 42, 0.32 MB); identity shares in links: 103 of 290 county links involve one (small groups marking
  cities, e.g. no religion × electric cars), pushing others out (owner chose a ~10-per-dataset cap on 2026-12-17; not built); the evidence ladder
  is not on 3D; per-inhabitant shuffle uses population by domicile even where a ratio divides by residents; Groups
  examples cannot open the matched view (`gmatch`) yet (flag decided, not built); register ÷ census not published (a rank copy of the absent
  share).
- Build: a change in `Core/` or the pack reruns every step once; a kept step re-hashes every published file (2.55 GB in
  ~1.2–1.7 s); a logo a site changes is picked up only with `--force --refresh`; the build report is 0.88 MB
  plus 4.6 MB of per-step issue lists; the 3D tab's
  echarts-gl chunk is ~569 kB gzip (prebuilt bundles, cannot be tree-shaken); a plain build asks no server, so a newer
  ONRC package needs `--changed`.
- Sources (all in the build report; details in module READMEs): TEMPO's pivot can hang (R-01); local budgets
  2015–2023 have no stated licence (O16); 27 old budget UAT names unmatched after 218 spelling aliases (kept in totals); payment names unplaced after 37
  spelling aliases (PNDL 35, PNRR 96 issue lines: names under another county's block, ambiguous or county-only; owner list in the roadmap); turnout above 100 % in 330 UAT
  rows, published as AEP gives them; SEAP places 21–45 % of a year's lei on UATs; POIM multi-county projects not
  spread; 53 declared-check warnings in 21 datasets (source defects, worded so; local-budget totals printed smaller than their parts: 104 cells name the neighbouring column); climate 2023 grid change flagged as a series break; RAN positions
  for 3.5 % of sites; locals 2008 not found (reCAPTCHA); Saligny paid share is per year, not cumulative; ANPM has no
  logo until www.anpm.ro resolves.
- City GTFS: 26 feeds "licence not stated"; several end 2026-12-30/31 and will be left out (`gtfs.expired`); Ploiești
  (calendar to 2080) averaged to 2027-06-18 (`gtfs.calendar-clipped`); Oradea has 14 stops in Hungary.
- Business: MF 2025 still filling; MF 2025 by CAEN leaves 6.5 % of filers in no section (codes that mean two
  sections, flagged `caen_rev3`); closures follow registration codes.
- Data notes: population by domicile includes emigrants; UAT areas differ from INS's land fund by a median 0.46 %;
  OSM coverage is uneven; region boundaries are unions of counties.
- Map and UI: image download CORS notice untested on a real basemap host. Never seen live: the 3D hover card and label (headless picking does not fire),
  overlay size labels; no person's look yet.
- A county's place page still has ~260 stand-out candidates: real extremes among ~2,000 indicators.
- Tourism: 15 ski slopes and 11 resorts unplaced (the source names only an area); SITUR guides are names only, not
  counted; "-" bed places or spaces are no number: 2 UATs (Bilca, Cârna) have no bed-places value (`situr.no_number`).
- e2e: full desktop 666 s with nothing else running (target 480 s); with a dozen agents building, place
  pages and timetable specs time out.
- Romanian of the new tabs and unit forms await the native review (O1).
- Hosting: no host chosen (O8); `E2E_BASE_URL` untested.
