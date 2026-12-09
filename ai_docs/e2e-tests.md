# End-to-end suite (Playwright)

## What it is

The Playwright suite in `src/UI/e2e`: how it runs, its tiers and conventions. What each spec covers, by wave:
[e2e-specs](e2e-specs.md). Commands and scripts: [build-and-run](build-and-run.md).

## Key files / paths

- `e2e/playwright.config.ts` (projects), `e2e/projects.mjs` (`TIMING`, read by the config and `affected.mjs`)
- `e2e/fixtures.ts` (`published`, `mapReady`), `e2e/axe.ts` (`audit`)
- `e2e/static-server.mjs` (the host), `e2e/affected.mjs` (+ `affected-tests.mjs`), `e2e/performance-budget.json`
- `e2e/live-stub.ts` (stubbed live feeds), `scripts/dist-lock.mjs` (the `dist` lock)

## How it works

- `npm run build && npm run e2e`: serves `dist/` on 4400 (`E2E_PORT`), Chromium with SwiftShader (MapLibre needs
  WebGL2). First time: `npx playwright install chromium`. External hosts blocked (no basemap); `E2E_NETWORK=1` allows them.
- One spec: `npm run e2e -- e2e/<spec>.ts` or `npx playwright test -c e2e/playwright.config.ts e2e/<spec>.ts` (without `-c`:
  "Invalid URL", no baseURL). Report: `npx playwright show-report playwright-report`; failure traces in `test-results/`.
- `baseURL` is `/en/`: specs open `page.goto('explore?…')` (no leading slash); `i18n.spec.ts` covers `/ro/`.
- `static-server.mjs` behaves like the host ADR-0026 asks for (language folders with their own SPA fallback, one
  `data/`, root page for the rest, 404 for missing files) and answers `Range` with 206 (PMTiles, ADR-0016); keep it so.
- Hosts (`Documentation/Hosting.md`): `E2E_BASE_URL=https://…/` runs the suite against a host (no local server);
  `static-server.mjs --headers <_headers> --compress` + `tools/host/check-host.sh <url>` try the host rules locally.
- Projects: `desktop` (parallel, 4 workers) and `timing` (specs asserting ms after a click/key: `gods-eye-response`,
  `indicator-picker`, `analytics-gallery`; 1 worker), run after desktop when affected or `--full` (report
  `playwright-report-timing/`, traces `test-results/e2e-timing/`). A new timing spec goes in `TIMING` in
  `e2e/projects.mjs` (one definition; types in `projects.d.mts`).
- **Tiers (ADR-0072):** `./build-test.sh` runs the smoke tests (`{ tag: '@smoke' }`: `smoke.spec.ts` opens every route
  of `app.routes.ts`; the shell keys, search, `/ro/`, axe on three pages) plus the affected specs (`e2e/affected.mjs
  --run`; `npm run e2e:changed`). Code: changes since `--base <ref>` (default `HEAD`); a changed app file → its importers
  up to the pages → specs that open them; shell, styles, config, `public/`, e2e helpers → all; xlf → i18n. Data: since
  the last passing run (`test-results/e2e-data-stamp.json`): `changelog.json` ids → specs that **name the id**; another
  published file → pages whose code calls its `dataSource.<method>(` (`DATA_READERS`), catalog members per
  `CATALOG_PARTS`; content, geo, countries → all; no stamp or a new bundle → all. `--full` runs everything (desktop,
  then timing) and writes `e2e-full-pass.json`: before a data release or deploy. `node e2e/affected.mjs --explain`
  prints the choice and why; `node --test e2e/affected-tests.mjs` tests it.
- Accessibility: `a11y-axe.spec.ts` runs axe-core WCAG 2.0–2.2 A/AA on every page; `dark-mode.spec.ts` the same in dark.
  `@axe-core/playwright` 4.14.1 is MPL-2.0, dev-only (never bundled), approved by the owner 2026-12-03.
- Performance: `performance.spec.ts` checks bytes (raw and gzip), requests and ready time per page against
  `performance-budget.json` (bytes +15 %, times ×2 with floors). After a change that moves a number on purpose:
  `UPDATE_BUDGET=1 npm run e2e -- e2e/performance.spec.ts`, then commit the JSON.
- Dist lock: `npm run build` (`scripts/build.mjs`) holds `dist/.build-lock` (its pid); the e2e config refuses to start
  while it is live and writes `dist/.e2e-running`, under which a build refuses.

## Gotchas / conventions

- Expected values are read or recomputed from the built data, never typed in; a console error fails the test. No test
  reaches the network (live feeds are stubbed).
- New specs: tag a test `@smoke` only if it is a page-opens/shell check (keep smoke ≤ 2 min); name the dataset and
  overlay ids a spec depends on literally (`'ro-city-transit'`), so a data change selects it.
- Exhaustive loops live in unit tests over `public/data` (`correlation-examples.published.spec.ts`;
  `/// <reference types="node" />` for `node:fs`); the browser keeps one case per kind.
- `audit(page, part…)` audits only those parts (each part matches at most one element). The whole place page
  (~47k elements) is audited by `place-page.spec`; `dark-mode.spec` audits each kind of part once (2026-12-09: the
  whole page passed 60 s under load). God's Eye's dossier lists every dataset of the place (~48k elements): audit its
  `header`, `.actions` and the section in question (`change-map.spec.ts`).
- Performance: wait for the deferred search box (`#lx-global-search-input`) before measuring a page with the shell. The
  dashboard's JS measures 644 or 788 kB depending on when lazy chunks load: set its budget from the larger run.
- Never run two Playwright runs at once: they share `test-results/`, and one deletes the other's traces (ENOENT on
  `browserContext.close`). Give a second run its own `--output <dir>`.
- Playwright hover polls: `count()` before `textContent()`, and move the pointer between tries.
