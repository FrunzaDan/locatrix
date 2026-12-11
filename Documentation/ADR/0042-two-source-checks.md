# ADR-0042: Two-source checks (agreement between an official count and a second source)

**Status:** Accepted (owner, 2026-12-04; wave 13; Research 07 ADR 6).

## Context
- Several things are counted by two sources (Research 07, measured 2026-12-04): schools
  (ministry 17,433 units vs OSM 5,715; 87 UATs where OSM has more, e.g. Cisnădioara), pharmacies (INS 8,485 vs OSM
  4,067; 1,369 UATs with INS > 0 and OSM 0), hospitals (INS vs OSM vs Ministry of Health), beds (INS vs MS: a ~20 k
  scope gap), family doctors (INS vs CNAS), population (domicile vs census).
- The question is whether the two agree, where and by how much; a correlation is the wrong reading. Disagreements
  are source problems to report, not values of a place, and must not be ranked as a "quality score" (an "OSM
  completeness" dataset was rejected for that reason, Research 07 D9).

## Decision
- **Declaration:** `Countries/<CC>/checks.json` (strict schema): per check an id, title and description (en/ro), source A
  (official) and B as `datasetId/indicatorId` (a side may sum several indicators of one dataset, `plus`), the level,
  the period rule (`latest` or `latest-shared`), and tests: `b-above-a`, `a-only`, `b-only`, plus a summary (totals,
  places with both, exact agreements, Pearson r for information only). Tests count only places with a value on both
  sides.
- **Step:** `checks`, a dependent of the datasets it reads (ADR-0034, ADR-0038). A missing input is a warning and the
  check is skipped, never a silent pass.
- **Output:** `checks.json` at the data root with both sources' credits, periods, counts per test and the places per
  test. The build report gets one `info` issue per finding (code `two-source`).
- **App:** Data operations shows the findings; a dashboard "Data checks" tile reads `checks.json` only. Texts say
  "the two sources differ here", never "error"; both dates shown; no better/worse colours, no ranks. The place page
  has a "Two sources" section from the same file. "Same thing, two sources" correlation templates show no R².

## Consequences
- A new source pair needs only a `checks.json` entry. Checks never change published values.
