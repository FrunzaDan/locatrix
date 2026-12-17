# Status (2026-12-17)

Current state only. Done work: `Documentation/Roadmap/history.md`; next and owner decisions:
`Documentation/Roadmap/roadmap.md`. Finishing waves 1–3 (2026-12-14) and the relations wave (2026-12-17) are merged and uncommitted; the local data no longer matches the pinned
bundle (new datasets and steps); no wave is running.

## Snapshot

- Pipeline: .NET 10 modules ([modules](modules.md)), spec files ([spec-kinds](spec-kinds.md)), kept steps by
  fingerprint. Last full plain build (2026-12-17 10:04, after the relations wave): 301 steps, 0 failed, 0 stale,
  697 s, peak RSS 3.02 GB;
  a no-change plain build keeps 297 steps (geography and catalog texts always run).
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

2026-12-17, after the relations wave (research by nine agents → Research 14; agents A, E, B, C, D, G, F; ADRs
0090–0092): full plain build 301 steps, 0 failed (new `relations`, `ro-census-2021-identity-shares`; census identity
tables, deaths by cause and vital events now partial by new warnings); stand-outs byte-identical; content 308 examples,
0 issues; `./build-test.sh --skip-e2e` passed (.NET 2751; web 374 files / 2592 tests; i18n 3131/3131; initial bundle
569.55 kB). **e2e skipped, nothing opened in a browser**: the Relations tab, the ladder and computed axes were tested
on fixtures and (by the agents) on the research extract, never on screen.

2026-12-15, after the leftovers wave (agents P, V, E; main session: infant mortality direction, fingerprint
definitions): three full plain builds (22:21, 23:50, 00:20), 299 steps, 0 failed, 0 stale, 644–754 s, peak RSS
2.74–3.03 GB; packed polygons left every published file identical but timestamps (9,887 compared), the last build only
moved city transit (Ploiești averaged from the new build date); `./build-test.sh --skip-e2e` passed (.NET 2720; web
362 files / 2482 tests; initial bundle 568.12 kB); full e2e twice with nothing else running: before E's axe change
desktop 871 s, 309 passed, 3 skipped, timing 26 passed, 1 failed (`analytics-gallery` flaky); after 666 s, 309
passed, 3 skipped, timing 27 passed. Headless browser look by agent V (~75 screenshots); **no person's look**.

2026-12-14, after the leftovers session (MDLPA unreadable files, weighted Gaps from the file, 37 payment spellings,
SITUR "-" as no value): `build --only` the five MDLPA payment and allocation sets, SITUR accommodation and ski slopes
and `gaps-series` (21 steps with dependents, 0 failed; 126 rates weighted; PNDL `geo.unmatched` 71 → 35 lines, PNRR
97 → 96; Bilca and Cârna `situr.no_number`), then the SITUR pair again for their Romanian notes;
`./build-test.sh --skip-e2e` passed (.NET 2714; web 360 files / 2473 tests; i18n 2899/2899; initial bundle 568.12 kB).
e2e skipped. **Nothing opened in a browser.** Then a full plain build (22:21): 299 steps, 0 failed; issue lists
as before apart from "kept, unchanged" notes.

2026-12-14, after finishing wave 3 (13 agents: boundary and logos keep, SEAP XLS validated from disk, build report
split per step, Gaps measures per period, region population sums, MF 2025 by CAEN Rev.3, SCL109B cross, unemployed
per 1,000, 218 old budget names, budget totals, check warnings, ski slopes, tile dots, 3D turn by public API): full
plain build 299 steps, 0 failed, 0 untranslated texts; `./build-test.sh --skip-e2e` passed (.NET 2691; web 359 files
/ 2462 tests; i18n 2899/2899; initial bundle 568.12 kB). e2e: the full suite ran once under heavy load (296 passed, 28 failed, mostly
timeouts); two specs fixed (embed-map timing, "Show departures" not offered without a station); the 20 failed or
affected spec files rerun: 88 passed, 1 skipped, 0 failed. **No browser check by a person.**

2026-12-14, after finishing wave 2 (`--changed` code changes, per-file keep hashes, strict XLS/ODS with the raw file
named, twins split per county, `memberOf` and region departures, initial bundle by per-component providers) and the
owner's local-budget decisions: `./build-test.sh --skip-e2e` passed (.NET 2631; web 355 files / 2432 tests; i18n
2897/2897; e2e skipped, **no browser check**; initial bundle 567.75 kB, under the 695 kB budget).

2026-12-14, after the finishing wave (readers, changelog ids, overlay sizes, departures rule, stand-out wording,
`soplace`, Gaps themes, style budgets, CESTRIN years, SITUR zeros, `points` number options, Ploiești, local budgets
2025): full plain build 296 steps, 0 failed (0 untranslated texts, no reader error); `./build-test.sh --skip-e2e`
passed (.NET 2592; web 353 files / 2423 tests; i18n 2897/2897; e2e skipped, **no browser check**; initial bundle
710.64 kB; component style warnings gone).

2026-12-11, after the analytics wave ([clusters](clusters.md), [standouts](standouts.md), links on changes, ADR-0089
rates): `./build-test.sh --skip-e2e` passed (.NET 2500; web 348 files / 2380 tests; i18n 2890/2890; e2e skipped, **no browser
check**; initial bundle 709.82 kB). Examples 149 correlations, 31 Groups, 21 Gaps (content step 0 issues); links: nuts3
130 of 300 tested on changes, lau 10 of 63; stand-outs lau 1,825 of 3,181 places at |z| ≥ 2; clusters nuts3 315, lau 193
indicators. After the gate: a `mortality` link family (links rebuilt); stand-outs at |z| ≥ 2.5 (owner; lau 329 places,
nuts3 13); 6 voters-by-age examples (155 correlations). Gate rerun after these: passed (.NET 2500; web 348 files / 2380 tests;
i18n 2890/2890; e2e skipped, **no browser check**; initial bundle 709.82 kB).

2026-12-11, after publishers' logos (ADR-0085, `Products/Logos`): `./build-test.sh --skip-e2e` passed (.NET 2462; web
341 files / 2312 tests; i18n 2741/2741; e2e skipped, **no browser check**; initial bundle 709.49 kB). 90 of 96
sources have an icon or logo (98 files, 3.8 MB); 25 logos drawn on a dark plate (contour until 2026-12-17); build report 2 `logo.unavailable`
(ANPM does not resolve), 4 `logo.none`.

Before that, 2026-12-11, after the details wave ([value-details](value-details.md), ADR-0084; [items](items.md) split per county):
`./build-test.sh --skip-e2e` passed (.NET 2412; web 339 files / 2306 tests; i18n 2741/2741; e2e skipped, **no browser
check**; initial bundle 708.64 kB). 27 datasets list 463,436 records in 3,059 files (99.7 MB, largest 1.64 MB);
844 indicators link their source table; 189 counts say "totals only", 12 with a related list. Build report: 0
`items.mismatch`, 0 `items.related-missing`, 0 untranslated texts.

## Known issues

- Relations wave (2026-12-17): `relations/RO/lau.json` 6.1 MB raw / 1.83 MB gzip (277 indicators × 3,181 places;
  nuts3 416 × 42, 0.32 MB); identity shares now in links: 103 of 290 county links involve one (small groups marking
  cities, e.g. no religion × electric cars), pushing others out (owner decision in the roadmap); the evidence ladder
  is not on 3D; per-inhabitant shuffle uses population by domicile even where a ratio divides by residents; Groups
  examples cannot open the matched view (`gmatch`) yet; register ÷ census not published (a rank copy of the absent
  share); Romanian of the new tabs awaits the native review (O1).
- Build: a change in `Core/` or the pack reruns every step once; a kept step re-hashes every published file (2.55 GB in
  ~1.2–1.7 s); `--changed` also runs code-changed steps (names the module); a failed logo fetch is retried only by
  `--refresh`; UAT polygons (4.55 M points) and protected areas (4.58 M points) are held packed (`PackedGeometry`,
  ~70 MB each, were ~175 MB) until the derived datasets, then released; the point locator's index
  (`PointInAreaIndex`) is ~25 MB (was ~560 MB); the build report is 0.88 MB plus 4.6 MB of per-step issue lists; the 3D tab's
  echarts-gl chunk is ~569 kB gzip (prebuilt bundles, cannot be tree-shaken); a plain build asks no server, so a newer
  ONRC package needs `--changed`.
- IGSU flood package expires 2027-02-24: builds warn from 2026-12-26 and fail after; no newer edition on
  data.gov.ro as of 2026-12-07.
- Sources (all in the build report; details in module READMEs): TEMPO's pivot can hang (R-01); local budgets
  2015–2023 have no stated licence (O16); 27 old budget UAT names unmatched after 218 spelling aliases (kept in totals); payment names unplaced after 37
  spelling aliases (PNDL 35, PNRR 96 issue lines: names under another county's block, ambiguous or county-only; owner list in the roadmap); turnout above 100 % in 330 UAT
  rows, published as AEP gives them; SEAP places 21–45 % of a year's lei on UATs; POIM multi-county projects not
  spread; 53 declared-check warnings in 21 datasets (source defects, worded so; local-budget totals printed smaller than their parts: 104 cells name the neighbouring column); climate 2023 grid change flagged as a series break; RAN positions
  for 3.5 % of sites; locals 2008 not found (reCAPTCHA).
- City GTFS: 26 feeds "licence not stated"; several end 2026-12-30/31 and will be left out (`gtfs.expired`); Ploiești
  (calendar to 2080) averaged to 2027-06-18 (`gtfs.calendar-clipped`); Oradea has 14 stops in Hungary.
- Business: seat ≠ place of activity; MF 2025 still filling; MF 2025 by CAEN leaves 6.5 % of filers in no section (codes that mean two sections, flagged `caen_rev3`); closures follow registration codes; `data/raw` holds ~10 GB of business sources.
- Data notes: population by domicile includes emigrants; UAT areas differ from INS's land fund by a median 0.46 %;
  OSM coverage is uneven; region boundaries are unions of counties.
- Map and UI: image download CORS notice untested on a real basemap host; relative dates count from the reader's clock
  by design (publication dates).
- Seen in headless Chromium on 2026-12-14 (agent V, ~75 screenshots, light/dark/`ro`/phone): the 3D quarter turn,
  low-zoom UAT dots, Gaps series and weighted view, Data operations issue lists, SITUR "-" UATs, Clusters, Stand-outs,
  change chips, logos, icons, finishing-wave items, region `memberOf`; 5 bugs fixed (Analytics tab row hid the open
  tab, lowercase "county" headings, first-period break label over the y axis, region dossier "6 × County: 6 other",
  departures note). Still unseen: the 3D hover card and label (headless picking), overlay size labels; a person's look.
- Ties in place ranks (owner, 2026-12-15, ADR-0037 amendment): percentile counts only places strictly worse,
  `latest.tied` published, the place page's stand-outs leave out values more than a quarter of places share (Bilca 190
  → 61 candidates before the page's other filters). A county still has ~260: real extremes among ~2,000 indicators.
- Small UI items fixed 2026-12-17 (UI leftovers): 3D chart label styles flat (the nested `textStyle` was ignored on
  3D axes and logged in dev builds); God's Eye layer panel stops above the status strip; light logos on a dark plate
  (ADR-0085 amendment); empty departures, live and nearby blocks take no room in the dossier. The 3D deprecation log
  shows only in dev builds: not rechecked there.
- Tourism: 15 ski slopes and 11 resorts unplaced (the source names only an area); SITUR guides are names only, not
  counted; "-" bed places or spaces are no number: 2 UATs (Bilca, Cârna) have no bed-places value (`situr.no_number`).
- e2e: full desktop 666 s with nothing else running (was 871 s; axe in the page, violations only; target 480 s); the
  `analytics-gallery` "moves the dots" test now checks the kept chart, not a race with the move (2026-12-15); with a dozen agents building, place
  pages and timetable specs time out (the F3 full run: 28 load failures, all passing on rerun).
- Layout wave: the 3D chart's hover card and hover label were never seen live (headless WebGL picking does not fire); 72 of 148 units have no plural forms by design
  (symbols, rates, shares, "million …"; ro "milioane lei" would need catalog rewording); Romanian unit forms await
  the native review (O1).
- Analytics wave: the
  pack change (`mortality` family) reruns every step once at the next full build; Saligny paid share is per year, not cumulative; Romanian labels of both tabs await the native review (O1).
- Logos (ADR-0085): ANPM has none until www.anpm.ro resolves; a logo a site changes is
  picked up only with `--force --refresh`.
- Hosting: no host chosen (O8); `E2E_BASE_URL` untested.
- The 2026-12-11 bug hunt's open items are fixed.
