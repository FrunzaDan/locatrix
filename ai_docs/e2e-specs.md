# End-to-end specs, by wave

## What it is

What the notable Playwright specs in `src/UI/e2e` cover and when they came, with the performance budget's measured
history. How the suite runs, its tiers and conventions: [e2e-tests](e2e-tests.md).

## Key files / paths

- `src/UI/e2e/<name>.spec.ts`; the budget in `e2e/performance-budget.json`

## How it works

- Pages and languages: `i18n.spec.ts` covers `/ro/`, the switch, the root page and old links (axe via `e2e/axe.ts`);
  `a11y-axe.spec.ts` audits maps, the God's Eye table and Analytics with and without places.
- Wave 11: period-player, change-map, per-capita, image-export, embed-map, place-print.
- Wave 12: `performance.spec.ts`; `dark-mode.spec.ts` (axe in dark on every page and the embed, switch persistence, first
  paint, print light, `theme=`); hosts (`E2E_BASE_URL`, `check-host.sh`).
- Wave 15: `overlay-pick.spec.ts` (tiled point click, `feature=` link to a tiled line, both asserting the sources; an
  unknown `otime` year's notice); `place-sections.spec.ts` (sections, a county value on a municipality page: label,
  source, keyboard; Two sources; parts of a whole through a modified `catalog.json`; axe).
- Live and trains: `live.spec.ts` stubs the USGS feed (`e2e/live-stub.ts`: published events, times moved near now; it
  answers per feed kind since the EMSC layer); `timetable.spec.ts` checks a known train at 2027-01-04 23:45 and
  Sighișoara's departures.
- Wave 17: `nearby.spec.ts`: Sighișoara's station via ro-rail-stations in God's Eye (no extra request, keyboard radius,
  axe) and on the place page (nothing before the button, exactly the point files + bounds after, axe).
- `indicator-picker.spec.ts`: search, Escape, recently used, keyboard, axe with the list open, typing latency (main-thread
  time per keystroke < 200 ms; Event Timing logged as `PICKER`, not asserted).
- M5: `former-ids.spec.ts`: God's Eye with `overlays=earthquakes` and the embedded map with a lent former dataset id
  open the layer at the current id and replace the address (ADR-0063).
- Wave 19: `analytics-links.spec.ts` (rows and counts from `links.json`, filters in the URL, a row opens 2D and 3D with
  the `wealth` control), `analytics-groups.spec.ts` (example keys, urban/rural counts, within toggle, bad grouping
  notice, axe), `correlation-residuals.spec.ts` (residual map at county and UAT level, keyboard, axe, CSV, sensitive
  rule, paradox chip against a recomputation).
- Wave 22 (ADR-0072): `smoke.spec.ts`, `@smoke` tags, the affected selection, `timing` project; exhaustive loops
  moved to unit tests; `audit(page, part…)` in `representation`, `place-twins`, `place-sections`.
- Waves A–C (God's Eye console, time, analyst): locators moved to the timeline bar; 13 stale selectors fixed in the
  specs of `d0b4970` and `6e1f4ed` (full run 2026-12-08). 2026-12-09: `dark-mode` (place page) and `change-map`
  (God's Eye dossier) audit by part (ADR-0072 amendment); full desktop 269 passed in 10.1 min.
- Place tabs (ADR-0078): place specs open a tab first (`openPlaceTab`, `showEveryPlaceTab` for one whole-page axe run,
  6 min timeout). UX wave 3 (ADR-0079, written, not run in the wave): `dataset-overview` (tabs, Overview, old
  `#indicator-` anchor → `?tab=indicators`), `category-page` (hero, maps, datasets, alias, unknown id, axe),
  `global-search` and `shell-nav` (palette), `performance` (waits for `#lx-search-trigger`). UX wave 4 (written, not
  run): tab links by `[data-testid="place-tabs"|"dataset-tabs"] a[data-tab]`; `place-versus`, `place-inside-maps`,
  `my-places`; UX waves 6–7 (not yet run): `place-distribution`, `place-changes`, `explore-swipe`, `find`, `share`; a phone test (arrows, swipe) in `dataset-overview`; `place-twins` exact names + Compare link.
- Full run 2026-12-10 (waves 3–5): 286 desktop + 27 timing passed after fixes (search button and palette named by
  their text, key hints drawn from CSS; 24 px compact source and member links; tab-aware selectors); the timetable
  dossier test audits the dossier, 2 min timeout.

## Performance budget history

- Wave 12: per page bytes, requests, ready time; echarts-gl only on Analytics' 3D tab.
- Wave 15: case `explore-ro`; catalog bytes include `catalog-descriptions/` (Explore 53,734 / 110,271 B gzip in O's
  clone); per page `catalogRaw`/`catalogGzip` (ADR-0044); cases `dataset-detail`, `dashboard-ro`, `dataset-detail-ro`.
- 2026-12-05: pages with the shell wait for the deferred search box (it loads `on idle`, so the dashboard measured with
  or without its ~144 kB of JS).
- Wave 16 X: place-uat 300,838 B gzip in 35 requests (`checks.json` on scroll); analytics-3d 307,841 B gzip (was
  1,168,472; featured default); analytics-compare 133,340 B gzip.
- Wave 17: remeasured (catalog +~20 % from 190 indicators and 17 sources: dashboard `catalogRaw` 691,352; God's Eye
  live data 741 → 352 kB gzip, the timetable now loads on a button).
- 2026-12-10 (after UX waves 3–5): catalog +19 % (new data). Place and dataset cases wait for the Overview map
  (`contentAndMap`; measuring before it raced): place-uat JS 324 → 1,086 kB gzip, data 380 → 1,357 kB (MapLibre's
  worker, tiles, the national `ro-population-uat` colouring the map), ready 1.9 → 4.3 s; dataset-detail JS 790 kB.
  Same day, cheaper: split at 1 MiB (ADR-0009) and later loads → place-uat JS 884 kB, data 669 kB; dataset-detail
  data 1,145 → 593 kB (build report only on Details); dashboard +9 requests (key figures read yearly files).
  Then tab panels built on first open (ADR-0078): place-uat ready 4.3 → 3.0 s (software WebGL; MapLibre's GPU setup
  is most of the rest, 0.3 s on a real GPU).
- 2026-12-10 (top and bottom, saved views): `explore-top-bottom` (two lists of 5, moves after Next period, axe,
  link to the place) and `saved-views` (save on Explore, dashboard list, axe, reopen, shared link in a new context);
  `hover-cards` (Explore's card with bar, rank, trend and hint; legend counts; a bar marks its county; the
  correlation key's sides add up to the counties on the chart; the trend map's legend by keyboard, axe);
  `correlation-linked` (highest fifth, a box over the whole chart, the map, axe, a map click picks a county; off for
  sensitive).
- 2026-12-10 (after UX waves 6–7): map pages wait until no request starts for 2 s (`quiet`; God's Eye measured
  381 or 737 kB gzip on one build, late boundary tiles): God's Eye data 847 kB budget, map pages +3–15 requests; JS
  unchanged within 5 %. `audit()` scrolls to the top for axe and back (a control under the sticky bar failed
  target-size).
- Durations: full desktop 837 → 615 s (wave 22, ADR-0072), 10.1 min (2026-12-09); slowest specs are timetable,
  place-page, dark-mode, live and nearby (target ≤ 8 min not met).
