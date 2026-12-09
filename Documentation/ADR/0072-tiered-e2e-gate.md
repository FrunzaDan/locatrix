# ADR-0072: A tiered end-to-end gate: smoke + affected by default, the full suite before a release

**Status:** Proposed (wave 22, 2026-12-07; owner: "find a solution not to build the whole thing e2e anymore …";
plan questions 5–8 assumed).

## Context
- Wave 21's `./build-test.sh` took 1,217 s, ~91 % of it in the browser suite (268 desktop tests in 14.9 min on 4
  workers, 27 timing tests in 3.5 min on 1). Every wave and most owner runs use the full suite.
- `build-test.sh --changed` (`e2e/affected.mjs`) runs only the specs a change can affect, but any data change (and the
  shell, global styles, config, e2e helpers) selects every spec; a wave always changes data.
- A few specs loop over every item (all 78 correlation examples) in the browser; two flakes came from load and from
  running while `dist` was being written.

## Options
1. **Tiers:** a smoke set always, plus the specs the changes affect (data mapped through the build's `changelog.json`),
   by default; the full suite with `--full`, required before a data release or a deploy.
2. The full suite always (today).
3. The full suite only in the owner's CI.

## Decision
- Option 1.
- **Smoke** (`@smoke` in the test title): every page opens, the shell, search, the Romanian build, axe on three pages;
  target ≤ 2 min.
- **Affected:** changes since a base (`HEAD` by default, `--base <ref>` for a wave). A changed dataset or overlay (from
  `changelog.json`) selects the specs that name its id; a catalog, content or boundaries change selects the pages that
  read them; the shell, global styles, config and e2e helpers still select all.
- **Full:** `./build-test.sh --full`; before `pack.sh` releases and deploys (`pack.sh` reminds when the last full pass
  is older than the build). The timing project runs when affected or with `--full`.
- Exhaustive loops move to unit tests over the same published files; one browser case per behaviour stays. Target:
  the full desktop suite ≤ 8 min on 4 workers.
- e2e does not start while the production build writes `dist` (a lock written by the build).

## Consequences
- A wave's gate is minutes; a regression outside the affected specs is caught by the next full run, before release.
- New specs choose smoke or not and name the dataset ids they depend on, so the mapping finds them.

## As built (wave 22, agent E)
- **Tiers:** `./build-test.sh` (default) runs `node e2e/affected.mjs --run --base <ref>` (default `HEAD`): the
  `@smoke` tests (`--grep @smoke`, own report `test-results/report-smoke`), then the affected desktop specs without
  their smoke tests, then the affected timing specs. `--full` (and any selection of "every spec") runs both projects
  whole. `--changed` is kept as an alias of the default. `--base` is checked to be a commit before anything builds.
- **Smoke** (`{ tag: '@smoke' }`): new `e2e/smoke.spec.ts` opens every route read from `app.routes.ts` (ids: the first
  published dataset and county; heading, title, map ready on map pages, no logged error), plus the shell keys
  (`shell-nav`), search (`global-search`, county by keyboard), `/ro/` (`i18n`), axe on Dashboard, God's Eye (map and
  table) and Datasets (`a11y-axe`).
- **Data since the last passing run, not since a commit** (published data is outside git): a passing run writes
  `test-results/e2e-data-stamp.json` (changelog length and newest entry; a hash per other published entry, the catalog
  per member). New changelog entries select the specs that name the id (whole id: `ro-city-transit` does not match
  `ro-city-transit-per-1000`). Another changed entry selects the pages whose code calls `dataSource.<method>(` for it
  (`DATA_READERS`, through the import graph to the routes) and specs naming the path; catalog members per
  `CATALOG_PARTS` (sources, categories, scenes, live); countries, content and geo reach the shell or every page and
  select all. `places/`, the build report and inputs follow the datasets' ids. No stamp, or a changelog that does not
  continue the recorded one (a new bundle), selects all. A passing full run also writes `e2e-full-pass.json`
  (`at`, the catalog's `generatedAt`) for `pack.sh`'s reminder.
- **Tests:** `e2e/affected-tests.mjs` (node's runner; 9 cases on the real import graph and specs), run by
  `build-test.sh` step 5.
- **Slow specs:** `correlation-templates` opens one example per kind (trend line, two sources, `yfrom`, 3D) instead of
  all 78 in 8 parts; every example is checked over `public/data` by the unit test
  `correlation-examples.published.spec.ts` (offered by `availableTemplates`, notes, ≥ 3 places with values on every
  axis; mutation-checked). `scenes` opens the fewest scenes that cover every kind of layer (2 of 5) and checks every
  scene's layers against the catalog without a browser. `timetable`: the slider and axe tests share one page.
  `audit(page, ...within)` (e2e/axe.ts) checks only the given parts: `representation`, `place-twins` and
  `place-sections` audit the part they test; the whole place page (~47k elements, 40–100 s of axe per test) is still
  audited by `place-page.spec.ts` (county and municipality, light) and `dark-mode.spec.ts` (dark).
- **Flake fixes:** `global-search` "/ before the deferred search" holds the search chunk (found in the build by its
  `lx-global-search` selector) until the key is pressed, instead of waiting for the placeholder (which the `on idle`
  load could remove before the wait saw it). `npm run build` is `scripts/build.mjs`: it holds `dist/.build-lock`
  (its pid) while `ng build` and `finish-build.mjs` run; the e2e config throws while that pid lives, and marks
  `dist/.e2e-running`, under which a build refuses. Stale markers (dead pid) are ignored.
- **Measured 2026-12-07** (E's clone, current data, 4 workers, no pipeline running, one run each): full desktop
  837 s / 266 tests (3,309 s of test time) → **615 s** / 265 tests (2,422 s); timing 130 → 128 s; full gate 968 → 745 s.
  Default tier: no change 25 s (16 smoke tests); one Analytics component changed 263 s (smoke + 19 specs, 88 + 17
  tests). Per spec: correlation-templates 259 → 35 s, representation 454 → 68 s, place-sections 258 → 95 s,
  place-twins 124 → 53 s, scenes 181 → 124 s; smoke.spec +26 s. The ≤ 8 min target is not met: next are timetable
  (163 s), place-page (152 s), dark-mode (141 s), live (120 s), nearby (106 s).

## Amendment (2026-12-09, owner): the dark place page and the God's Eye dossier are audited by part

Under a full parallel run, the whole-page axe pass in `dark-mode.spec.ts` (the place page) and in `change-map.spec.ts`
(God's Eye with a place's dossier, which lists every dataset of the place, ~48k elements) went past the 60 s test
timeout. Both now use `audit(page, ...within)`: dark mode audits each kind of place-page part once (header, facts,
breadcrumbs, section nav, headlines, stand-out, the first value section, Two sources, representation, twins,
neighbours, nearby, children, gaps, sources, downloads); change-map audits the layer panel, the table and the
dossier's header, actions and mapped dataset. The whole place page stays audited in light by `place-page.spec.ts`;
the whole of God's Eye by `a11y-axe.spec.ts` and `dark-mode.spec.ts` (without a place selected).
