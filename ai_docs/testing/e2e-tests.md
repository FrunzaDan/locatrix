# End-to-end suite (Playwright)

Read when: you run, add or fix a browser test. What each spec covers: [e2e-specs](e2e-specs.md).
Last verified: 2026-12-30, 715ef310

## What it is

The Playwright suite in `src/UI/e2e`: how it runs, its tiers and conventions. What specs cover:
[e2e-specs](e2e-specs.md). Commands: [build-and-run](../workflows/build-and-run.md).

## Key files / paths

- `e2e/playwright.config.ts`, `e2e/projects.mjs` (`TIMING`), `e2e/fixtures.ts` (`published`, `mapReady`),
  `e2e/axe.ts` (`audit`), `e2e/static-server.mjs` (the host), `e2e/affected.mjs`, `e2e/performance-budget.json`,
  `e2e/live-stub.ts`, `scripts/dist-lock.mjs`.

## How it works

- `npm run build && npm run e2e`: serves `dist/` on 4400 (`E2E_PORT`), Chromium with SwiftShader (WebGL2). External
  hosts blocked (`E2E_NETWORK=1` allows them). First time: `npx playwright install chromium`.
- One spec: `npm run e2e -- e2e/<spec>.ts` (a bare `npx playwright test` without `-c e2e/playwright.config.ts`
  fails with "Invalid URL"). `baseURL` is `/en/`: `page.goto('explore?…')`, no leading slash.
- `static-server.mjs` behaves like the host ADR-0026 asks for (language folders, one `data/`, 404s, Range → 206).
  `E2E_BASE_URL` runs against a real host (`Documentation/Hosting.md`).
- Projects: `desktop` (4 workers) and `timing` (specs asserting ms; 1 worker, after desktop; list in `TIMING`).
- Tiers (ADR-0072): `./build-test.sh` runs `@smoke` (every route, shell keys, search, `/ro/`, axe on three pages)
  plus affected specs: code changed since `--base` → importers → pages → specs; data changed since the last passing
  run → specs naming the id or pages reading the file. `--full` runs all. `node e2e/affected.mjs --explain` says why.
- Accessibility: `a11y-axe.spec.ts` (WCAG 2.0–2.2 A/AA on the dashboard, Explore, God's Eye, datasets, Analytics) and `dark-mode.spec.ts`. The
  other pages have their only light axe run in their own spec (`about`, `checks` for Data operations, `category-page`, `find`, `compare-maps`,
  `place-claims`, `place-page`, `embed-map`, `share`): keep it there.
  `@axe-core/playwright` is MPL-2.0, dev-only, owner-approved.
- Performance: `performance.spec.ts` against the budget (bytes +15 %, times and the catalog ×2); after an intended change
  `UPDATE_BUDGET=1 npm run e2e -- e2e/performance.spec.ts`.
- Dist lock: `npm run build` holds `dist/.build-lock`; e2e refuses to start while it is live and vice versa.

## Gotchas / conventions

- A browser test is for what only a browser shows: a journey over pages, Back, focus, scroll, layout, WebGL, requests, print, downloads. Wording,
  fallbacks of a bad link, options offered and number formats go in a unit spec. Before adding a test, look for one that already opens the
  same page in the same state and add the step there.
- Do not delete a test because another covers it without opening the other: two specs can each look covered by the other.
- `layout-overflow` stops at 390 px, in English; `documentElement.scrollWidth` hardly fails (`.content` clips), so measure the part itself.
- Expected values are read from the built data, never typed in; a console error fails the test; no network.
- Tag `@smoke` only page-opens/shell checks (smoke ≤ 2 min). Name the dataset/overlay ids a spec depends on literally,
  so a data change selects it. Exhaustive loops belong in unit tests over `public/data`.
- `audit(page, part…)` audits parts: a spec about one part of a big page (place page, ~100k elements with every tab
  shown) audits that part; `place-page.spec.ts` (a county) and `place-sections.spec.ts` (a municipality) audit the whole page.
- Wait for animations by `playState`, never by `finished`: Chromium leaves that promise open now and then for one that has ended, and
  the audit of a county's page hung on it until its 6-minute limit (2026-12-24).
- `audit` runs axe in the page (`setLegacyMode()`) keeping only violation nodes (`resultTypes`, set before
  `withTags`: `options()` replaces them); the default `runPartial` ran a worker out of heap on the whole place page.
  Legacy mode skips cross-origin iframes; the app draws none.
- Map pages wait until no request starts for 2 s before measuring; pages with the shell wait for `#lx-search-trigger`.
- Never run two Playwright runs at once (shared `test-results/`); give a second one `--output <dir>`.
- Hover polls: `count()` before `textContent()`, and move the pointer between tries.
