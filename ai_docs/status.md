# Status (2026-12-11)

Current state only. Done work: `Documentation/Roadmap/history.md`; next and owner decisions:
`Documentation/Roadmap/roadmap.md`. The analytics wave (ADRs 0086–0089, 2026-12-11) is merged and uncommitted; the local data no longer matches the pinned bundle (new datasets and steps); no wave is running.

## Snapshot

- Pipeline: .NET 10 modules ([modules](modules.md)), spec files ([spec-kinds](spec-kinds.md)), kept steps by
  fingerprint. Last full plain build (2026-12-11): 284 steps, 0 failed, 631 s, peak 3.05 GB.
- Data (`src/UI/public/data`, 2.4 GB, pinned bundle `data-2026-12-11T07-09-54Z`, older than the local data): 251 datasets,
  2,135 indicators, 26 overlays, 96 sources, 7 scenes; levels country, 8 regions, 42 counties, 3,181 UATs; place
  files, links, twins, checks, content and examples, MPs, rail timetables, 28 city GTFS feeds, feature search index,
  two live earthquake layers (browser-direct).
- Pages: Dashboard (My places, saved views), Explore, God's Eye, Datasets, category pages, place pages, Find,
  Compare (up to three places), Analytics (compare, correlation 2D/3D, Groups, Links found, Gaps, Clusters, Stand-outs), About, Data
  operations, embeds, search palette.
- Cross-cutting: every view in the URL; keyboard maps; WCAG 2.2 AA by axe; dark mode; English and Romanian.

## Last verified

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

Before that, 2026-12-11, after the "which ones?" wave ([items](items.md), ADR-0083): `./build-test.sh --skip-e2e` passed (.NET
2348; web 337 files / 2293 tests; i18n 2705/2705; e2e skipped, **no browser check**; initial bundle 708.44 kB). 20
datasets publish `items.json` (209,184 records, 43.6 MB, loaded on click); build report 0 `items.mismatch`.

## Known issues

- Build: a change in `Core/` or the pack reruns every step once; the keep check does not read kept yearly files;
  `--changed` does not notice code changes; `RunMemo` holds ~470 MB of UAT polygons; the build report is ~5.7 MB;
  the 3D tab's echarts-gl chunk ~450 kB gzip; `shell.component.scss` 8.85 kB (6 kB budget warning).
- IGSU flood package expires 2027-02-24: builds warn from 2026-12-26 and fail after; no newer edition on
  data.gov.ro as of 2026-12-07.
- Sources (all in the build report; details in module READMEs): TEMPO's pivot can hang (R-01); local budgets
  2015–2023 have no stated licence (O16); 647 old UAT names unmatched (kept in totals); turnout above 100 % in 330 UAT
  rows, published as AEP gives them; SEAP places 21–45 % of a year's lei on UATs; POIM multi-county projects not
  spread; 42 declared-check warnings in 13 datasets; climate 2023 grid change flagged as a series break; RAN positions
  for 3.5 % of sites; locals 2008 not found (reCAPTCHA).
- City GTFS: 26 feeds "licence not stated"; several end 2026-12-30/31 and will be left out (`gtfs.expired`); Ploiești
  not read (calendar to 2080); Oradea has 14 stops in Hungary.
- Business: seat ≠ place of activity; MF 2025 still filling; closures follow registration codes; ONRC's newest
  package picked only with `--refresh`; `data/raw` holds ~10 GB of business sources.
- Data notes: population by domicile includes emigrants; UAT areas differ from INS's land fund by a median 0.46 %;
  OSM coverage is uneven; region boundaries are unions of counties.
- Map and UI: small UATs vanish below zoom 4; image download CORS notice untested on a real basemap host; "Show
  departures" shows for every place; the 3D quarter turn uses echarts-gl private members; relative dates use the
  browser clock; links residual table prints "%" for percentage points.
- e2e: full desktop ~10 min (target 8); big-page axe can pass 60 s under load. The full suite has not run since the
  layout wave (ADR-0081) and the data release `data-2026-12-11T07-09-54Z`.
- Layout wave: the 3D chart's hover card and hover label were never seen live (headless WebGL picking does not fire);
  `place-overview.component.scss` 7.84 kB (6 kB budget warning); 72 of 148 units have no plural forms by design
  (symbols, rates, shares, "million …"; ro "milioane lei" would need catalog rewording); Romanian unit forms await
  the native review (O1).
- Analytics wave: Clusters, Stand-outs, the place-page section and the change chips never seen in a browser; the
  pack change (`mortality` family) reruns every step once at the next full build; Stand-outs has no place key in the
  URL; Saligny paid share is per year, not cumulative; Romanian labels of both tabs await the native review (O1).
- Logos (ADR-0085): not yet seen in a browser; ANPM has none until www.anpm.ro resolves; a logo a site changes is
  picked up only with `--force --refresh`.
- Icons wave: not yet seen in a browser (heading icons, nudges, lazy icon chunk timing); `shell.component.scss`
  8.60 kB (6 kB budget warning).
- Hosting: no host chosen (O8); `E2E_BASE_URL` untested.
- Bug hunt 2026-12-11, found and not fixed: `CsvReader` and `XlsxReader` accept an unclosed quote or a bad
  shared-string index silently (throwing could fail sources that build today; needs a full run); the changelog
  keeps overlay ids from before their rename; the place page's stand-out "Rank (0–100)" is a value percentile,
  not direction-aware. The fixes were rebuilt into the published data on 2026-12-12 (full build, not yet packed
  as a data release).
