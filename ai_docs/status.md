# Status (2026-12-11)

Current state only. Done work: `Documentation/Roadmap/history.md`; next and owner decisions:
`Documentation/Roadmap/roadmap.md`. The layout wave (ADR-0081, 2026-12-11) is uncommitted except the data pointer (`82ed549`); no wave is running.

## Snapshot

- Pipeline: .NET 10 modules ([modules](modules.md)), spec files ([spec-kinds](spec-kinds.md)), kept steps by
  fingerprint. Last full plain build (2026-12-11): 284 steps, 0 failed, 631 s, peak 3.05 GB.
- Data (`src/UI/public/data`, 2.4 GB, bundle `data-2026-12-11T07-09-54Z`, matching the local data): 244 datasets,
  2,099 indicators, 26 overlays, 96 sources, 7 scenes; levels country, 8 regions, 42 counties, 3,181 UATs; place
  files, links, twins, checks, content and examples, MPs, rail timetables, 28 city GTFS feeds, feature search index,
  two live earthquake layers (browser-direct).
- Pages: Dashboard (My places, saved views), Explore, God's Eye, Datasets, category pages, place pages, Find,
  Analytics (compare, correlation 2D/3D, Groups, Links found, Gaps), About, Data operations, embeds, search palette.
- Cross-cutting: every view in the URL; keyboard maps; WCAG 2.2 AA by axe; dark mode; English and Romanian.

## Last verified

2026-12-11, after the icons wave (ADR-0082): `./build-test.sh --skip-e2e` passed (.NET 2240; web 329 files / 2251
tests; i18n 2631/2631; initial bundle 707.60 kB, over the 695 kB warning, down from 716.20 kB). No e2e and no browser
check since the layout wave's `layout-overflow.spec.ts` run.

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
- Icons wave: not yet seen in a browser (heading icons, nudges, lazy icon chunk timing); `shell.component.scss`
  8.60 kB (6 kB budget warning).
- Hosting: no host chosen (O8); `E2E_BASE_URL` untested.
