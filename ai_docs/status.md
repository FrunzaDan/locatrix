# Status (2026-12-14)

Current state only. Done work: `Documentation/Roadmap/history.md`; next and owner decisions:
`Documentation/Roadmap/roadmap.md`. Finishing waves 1–3 (2026-12-14) are merged and uncommitted; the local data no longer matches the pinned
bundle (new datasets and steps); no wave is running.

## Snapshot

- Pipeline: .NET 10 modules ([modules](modules.md)), spec files ([spec-kinds](spec-kinds.md)), kept steps by
  fingerprint. Last full plain build (2026-12-14, after finishing wave 3): 299 steps, 0 failed, 805 s, peak RSS 3.28 GB;
  a no-change plain build keeps 297 steps (geography and catalog texts always run).
- Data (`src/UI/public/data`, 2.5 GB, pinned bundle `data-2026-12-11T07-09-54Z`, older than the local data): 254 datasets,
  2,156 indicators, 26 overlays, 98 sources, 7 scenes; levels country, 8 regions, 42 counties, 3,181 UATs; place
  files, links, twins, checks, content and examples, MPs, rail timetables, 29 city GTFS feeds, a station-to-place index, feature search index,
  two live earthquake layers (browser-direct).
- Pages: Dashboard (My places, saved views), Explore, God's Eye, Datasets, category pages, place pages, Find,
  Compare (up to three places), Analytics (compare, correlation 2D/3D, Groups, Links found, Gaps, Clusters, Stand-outs), About, Data
  operations, embeds, search palette.
- Cross-cutting: every view in the URL; keyboard maps; WCAG 2.2 AA by axe; dark mode; English and Romanian.

## Last verified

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
sources have an icon or logo (98 files, 3.8 MB); 25 logos drawn with a contour; build report 2 `logo.unavailable`
(ANPM does not resolve), 4 `logo.none`.

Before that, 2026-12-11, after the details wave ([value-details](value-details.md), ADR-0084; [items](items.md) split per county):
`./build-test.sh --skip-e2e` passed (.NET 2412; web 339 files / 2306 tests; i18n 2741/2741; e2e skipped, **no browser
check**; initial bundle 708.64 kB). 27 datasets list 463,436 records in 3,059 files (99.7 MB, largest 1.64 MB);
844 indicators link their source table; 189 counts say "totals only", 12 with a related list. Build report: 0
`items.mismatch`, 0 `items.related-missing`, 0 untranslated texts.

## Known issues

- Build: a change in `Core/` or the pack reruns every step once; a kept step re-hashes every published file (2.55 GB in
  ~1.2–1.7 s); `--changed` also runs code-changed steps (names the module); a failed logo fetch is retried only by
  `--refresh`; UAT polygons (476 MB) and protected areas (~300 MB) are held until the derived datasets, then released
  (full-build peak RSS 3.28 GB); the build report is 0.88 MB plus 4.6 MB of per-step issue lists; the 3D tab's
  echarts-gl chunk is ~569 kB gzip (prebuilt bundles, cannot be tree-shaken); a plain build asks no server, so a newer
  ONRC package needs `--changed`.
- IGSU flood package expires 2027-02-24: builds warn from 2026-12-26 and fail after; no newer edition on
  data.gov.ro as of 2026-12-07.
- Sources (all in the build report; details in module READMEs): TEMPO's pivot can hang (R-01); local budgets
  2015–2023 have no stated licence (O16); 27 old budget UAT names unmatched after 218 spelling aliases (kept in totals); PNDL/PNRR payment names not aliased; turnout above 100 % in 330 UAT
  rows, published as AEP gives them; SEAP places 21–45 % of a year's lei on UATs; POIM multi-county projects not
  spread; 53 declared-check warnings in 21 datasets (source defects, worded so; local-budget totals printed smaller than their parts: 104 cells name the neighbouring column); climate 2023 grid change flagged as a series break; RAN positions
  for 3.5 % of sites; locals 2008 not found (reCAPTCHA).
- City GTFS: 26 feeds "licence not stated"; several end 2026-12-30/31 and will be left out (`gtfs.expired`); Ploiești
  (calendar to 2080) averaged to 2027-06-18 (`gtfs.calendar-clipped`); Oradea has 14 stops in Hungary.
- Business: seat ≠ place of activity; MF 2025 still filling; MF 2025 by CAEN leaves 6.5 % of filers in no section (codes that mean two sections, flagged `caen_rev3`); closures follow registration codes; `data/raw` holds ~10 GB of business sources.
- Data notes: population by domicile includes emigrants; UAT areas differ from INS's land fund by a median 0.46 %;
  OSM coverage is uneven; region boundaries are unions of counties.
- Map and UI: image download CORS notice untested on a real basemap host; the 3D quarter turn (public API now) and the
  low-zoom UAT dots never seen live; relative dates count from the reader's clock by design (publication dates).
- Tourism: 15 ski slopes and 11 resorts unplaced (the source names only an area); SITUR guides are names only, not
  counted.
- e2e: full desktop ~10 min unloaded (target 8); big-page axe can pass 60 s under load; with a dozen agents building,
  place pages and timetable specs time out (the F3 full run: 28 load failures, all passing on rerun).
- Layout wave: the 3D chart's hover card and hover label were never seen live (headless WebGL picking does not fire); 72 of 148 units have no plural forms by design
  (symbols, rates, shares, "million …"; ro "milioane lei" would need catalog rewording); Romanian unit forms await
  the native review (O1).
- Analytics wave: Clusters, Stand-outs, the place-page section and the change chips never seen in a browser; the
  pack change (`mortality` family) reruns every step once at the next full build; Saligny paid share is per year, not cumulative; Romanian labels of both tabs await the native review (O1).
- Logos (ADR-0085): not yet seen in a browser; ANPM has none until www.anpm.ro resolves; a logo a site changes is
  picked up only with `--force --refresh`.
- Icons wave: not yet seen in a browser (heading icons, nudges, lazy icon chunk timing).
- Hosting: no host chosen (O8); `E2E_BASE_URL` untested.
- Finishing wave (2026-12-14): nothing seen in a browser (sidebar and category cards split out, stand-out wording,
  `soplace`, Gaps theme chips, departures rule, overlay sizes); `MdlpaSources` and
  `LocalBudgetSource` catch `InvalidDataException` only, so a CSV defect fails the whole dataset. The 2026-12-11 bug
  hunt's open items are fixed.
