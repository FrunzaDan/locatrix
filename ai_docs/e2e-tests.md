# End-to-end suite (Playwright)

## What it is

The Playwright suite in `src/UI/e2e`. Commands and scripts: [build-and-run](build-and-run.md).

## How it works

- `npm run build && npm run e2e`: serves `dist/` on 4400 (`E2E_PORT`), Chromium with SwiftShader (MapLibre needs
  WebGL2). First time: `npx playwright install chromium`. External hosts blocked (no basemap); `E2E_NETWORK=1` allows them.
- `baseURL` is `/en/`: specs open `page.goto('explore?…')` (no leading slash); `i18n.spec.ts` covers `/ro/`, the switch,
  the root page and old links (axe via the shared `e2e/axe.ts`).
- Expected values are read from the built data, never typed in; a console error fails the test.
- `e2e/static-server.mjs` behaves like the host ADR-0026 asks for (language folders with their own SPA fallback, one
  `data/`, root page for the rest, 404 for missing files) and answers `Range` with 206 (PMTiles, ADR-0016); keep it so.
- `e2e/a11y-axe.spec.ts`: axe-core WCAG 2.0–2.2 A/AA rules on every page (maps, God's Eye table, Analytics with and
  without places); a violation fails with its rule and selectors. `@axe-core/playwright` 4.14.1 is MPL-2.0, dev-only
  (never bundled), approved by the owner 2026-12-03; the runtime rule (MIT/Apache-2.0/BSD) is unchanged.
- One spec: `npm run e2e -- e2e/<spec>.ts` or `npx playwright test -c e2e/playwright.config.ts e2e/<spec>.ts` (without `-c`:
  "Invalid URL", no baseURL). Wave 11 specs: period-player, change-map, per-capita, image-export, embed-map, place-print.
- `e2e/performance.spec.ts` (wave 12): bytes (raw and gzip), requests and ready time per page against
  `e2e/performance-budget.json` (bytes +15 %, times ×2 with floors); echarts-gl only on Analytics' 3D tab. After a change
  that moves a number on purpose: `UPDATE_BUDGET=1 npm run e2e -- e2e/performance.spec.ts`, then commit the JSON.
  Wave 15: case `explore-ro`; catalog bytes include `catalog-descriptions/` (Explore 53,734 / 110,271 B gzip in O's clone).
  Each page with the shell waits for the deferred search box (`#lx-global-search-input`) before measuring: it loads
  `on idle`, so the dashboard used to measure with or without its ~144 kB of JS (2026-12-05).
  Wave 16 X: place-uat 300,838 B gzip in 35 requests (`checks.json` on scroll); analytics-3d 307,841 B gzip (was
  1,168,472; featured default); analytics-compare 133,340 B gzip.
  Wave 17: remeasured (catalog +~20 % from 190 indicators and 17 sources: dashboard `catalogRaw` 691,352; God's Eye
  live data 741 → 352 kB gzip, the timetable now loads on a button).
- `overlay-pick.spec.ts` (wave 15): tiled point click, `feature=` link to a tiled line (both assert the sources), unknown
  `otime` year notice.
  Per page also `catalogRaw`/`catalogGzip` (ADR-0044), cases `dataset-detail`, `dashboard-ro`, `dataset-detail-ro`.
  The dashboard's JS measures 644 or 788 kB depending on when lazy chunks load: after `UPDATE_BUDGET`, set its
  `jsRaw`/`jsGzip`/`requests` from the larger run (comment in the JSON).
- `dark-mode.spec.ts`: axe in dark on every page and the embed, switch persistence, first paint, print light, `theme=`.
- `place-sections.spec.ts` (wave 15): sections, a county value on a municipality page (label, source, keyboard), Two sources,
  parts of a whole through a modified `catalog.json`; axe.
- Hosts (wave 12, `Documentation/Hosting.md`): `E2E_BASE_URL=https://…/` runs the suite against a host (no local server);
  `static-server.mjs --headers <_headers> --compress` + `tools/host/check-host.sh <url>` try the host rules locally.
- Report: `npx playwright show-report playwright-report`; failure traces in `test-results/`.
- `live.spec.ts` stubs the USGS feed (`e2e/live-stub.ts`: published events, times moved near now); `timetable.spec.ts`
  checks a known train at 2027-01-04 23:45 and Sighișoara's departures. No test reaches the network.
- `former-ids.spec.ts` (M5): God's Eye with `overlays=earthquakes` and the embedded map with a lent former dataset id open
  the layer at the current id and replace the address (ADR-0063).
- `nearby.spec.ts` (wave 17): Sighișoara's station via ro-rail-stations in God's Eye (no extra request, keyboard radius,
  axe) and on the place page (nothing before the button, exactly the point files + bounds after, axe).
- `indicator-picker.spec.ts`: search, Escape, recently used, keyboard, axe with the list open, typing latency (main-thread
  time per keystroke < 200 ms; Event Timing logged as `PICKER`, not asserted).
- Projects: `desktop` (parallel, 4 workers) and `timing` (specs asserting ms after a click/key: `gods-eye-response`,
  `indicator-picker`, `analytics-gallery`; 1 worker), run after desktop when affected or `--full` (report
  `playwright-report-timing/`, traces `test-results/e2e-timing/`). A new timing spec goes in `TIMING` in the config
  and in `affected.mjs`.
- **Tiers (ADR-0072):** `./build-test.sh` runs the smoke tests (`{ tag: '@smoke' }`: `smoke.spec.ts` opens every route
  of `app.routes.ts`; the shell keys, search, `/ro/`, axe on three pages) plus the affected specs (`e2e/affected.mjs
  --run`; `npm run e2e:changed`). Code: changes since `--base <ref>` (default `HEAD`); a changed app file → its importers
  up to the pages → specs that open them; shell, styles, config, `public/`, e2e helpers → all; xlf → i18n. Data: since
  the last passing run (`test-results/e2e-data-stamp.json`): `changelog.json` ids → specs that **name the id**; another
  published file → pages whose code calls its `dataSource.<method>(` (`DATA_READERS`), catalog members per
  `CATALOG_PARTS`; content, geo, countries → all; no stamp or a new bundle → all. `--full` runs everything (desktop,
  then timing) and writes `e2e-full-pass.json`: before a data release or deploy. `node e2e/affected.mjs --explain`
  prints the choice and why; `node --test e2e/affected-tests.mjs` tests it.
- New specs: tag a test `@smoke` only if it is a page-opens/shell check (keep smoke ≤ 2 min); name the dataset and
  overlay ids a spec depends on literally (`'ro-city-transit'`), so a data change selects it.
- Exhaustive loops live in unit tests over `public/data` (`correlation-examples.published.spec.ts`: every example
  offered with ≥ 3 places; `/// <reference types="node" />` for `node:fs`); the browser keeps one case per kind
  (correlation examples, scenes by kind of layer). `audit(page, part…)` (e2e/axe.ts) audits only those parts: specs
  about one part of the place page use it; the whole page is audited by place-page.spec and dark-mode.spec.
- Dist lock: `npm run build` (`scripts/build.mjs`) holds `dist/.build-lock` (its pid); the e2e config refuses to start
  while it is live and writes `dist/.e2e-running`, under which a build refuses (`scripts/dist-lock.mjs`).
- Wave 19: `analytics-links.spec.ts` (tab lists rows and counts from `links.json`, filters in the URL, a row opens 2D and
  3D with the `wealth` control), `analytics-groups.spec.ts` (example keys, urban/rural counts, within toggle, bad grouping
  notice, axe), `correlation-residuals.spec.ts` (residual map at county and UAT level, keyboard, axe, CSV, sensitive
  rule, paradox chip against a recomputation). Expected values are recomputed from published files, never typed in.
