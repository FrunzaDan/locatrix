# ADR-0072: A tiered end-to-end gate: smoke + affected by default, the full suite before a release

**Status:** Proposed (wave 22, 2026-12-07; owner: "find a solution not to build the whole thing e2e anymore …").

## Context
- Wave 21's `./build-test.sh` took 1,217 s, ~91 % in the browser suite. `--changed` selected every spec on any data
  change, and a wave always changes data. Some specs looped over every item in the browser; two flakes came from load
  and from running while `dist` was being written.

## Decision
- **Default tier** (`./build-test.sh`, `node e2e/affected.mjs --run --base <ref>`, default `HEAD`): the `@smoke` tests,
  then the affected desktop specs, then affected timing specs. `--changed` is an alias.
- **Smoke** (`{ tag: '@smoke' }`, `e2e/smoke.spec.ts`): every route from `app.routes.ts` opens, the shell keys, search,
  `/ro/`, axe on Dashboard, God's Eye and Datasets. Target ≤ 2 min.
- **Affected:** code changes since the base; data changes since the last passing run (published data is outside git),
  recorded in `test-results/e2e-data-stamp.json`. A new changelog entry selects the specs naming that id (whole id);
  other changes select the pages whose code reads them (`DATA_READERS`, `CATALOG_PARTS`, through the import graph);
  shell, global styles, config, e2e helpers, countries, content and geo select all. No stamp, or a changelog that does
  not continue the recorded one, selects all. Tested by `e2e/affected-tests.mjs`.
- **Full:** `./build-test.sh --full`, required before a data release or deploy; a passing full run writes
  `e2e-full-pass.json`, and `pack.sh` reminds when it is older than the build.
- **Exhaustive loops leave the browser:** checks over every example or scene run as unit tests over the published
  files; one browser case per behaviour stays. `audit(page, ...within)` (`e2e/axe.ts`) audits only the parts a spec
  tests; axe over the ~47k-element place page took 40–100 s per test.
- **dist lock** (`scripts/dist-lock.mjs`): `npm run build` (`scripts/build.mjs`) holds `dist/.build-lock` while it
  writes; e2e refuses to start under it and marks `dist/.e2e-running`, under which a build refuses. Stale markers
  (dead pid) are ignored.

## Consequences
- A wave's gate is minutes; regressions elsewhere are caught by the next full run, before release.
- New specs choose smoke or not and name the dataset ids they depend on.
- Measured 2026-12-07: full desktop 837 → 615 s, full gate 968 → 745 s; default tier with no change 25 s. The ≤ 8 min
  full-desktop target is not met yet.

## Amendment (2026-12-09, owner): dark place page and God's Eye dossier audited by part
- Under a full parallel run the whole-page axe passes in `dark-mode.spec.ts` and `change-map.spec.ts` (~48k elements)
  passed the 60 s timeout. Both now audit each kind of part once; the whole place page stays audited in light by
  `place-page.spec.ts`, and the whole of God's Eye by `a11y-axe.spec.ts` and `dark-mode.spec.ts` (no place selected).
