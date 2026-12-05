# ADR-0042: Two-source checks (agreement between an official count and a second source)

**Status:** Accepted (owner, 2026-12-04, "accept the ADRs as proposed"; wave 13 (`Documentation/Roadmap/history.md`); Research 07 ADR 6).

## Context
- Several things are counted by two published sources (Research 07 `correlations.md` §3, measured 2026-12-04):
  schools (ministry 17,433 units vs OSM 5,715; 87 UATs where OSM has more: stale-point candidates, e.g. Cisnădioara),
  pharmacies (INS 8,485 vs OSM 4,067; 1,369 UATs with INS > 0 and OSM 0), hospitals (INS vs OSM vs Ministry of
  Health), beds (INS vs MS: a ~20 k scope gap), family doctors (INS vs CNAS), population (domicile vs census).
- A correlation (r) is the wrong reading: the question is whether the two agree, where, and by how much.
- "Never drop source problems silently": disagreements are source problems worth reporting, but they are not values
  of a place and must not be ranked as a "quality score".

## Options
1. Publish an "OSM completeness" dataset. Rejected (Research 07 D9): a ranked data-quality value per place invites
   the wrong reading.
2. **Declared checks per country, run by a pipeline step, published as findings.** Chosen.
3. Leave it to the correlation tab. Kept as a complement: "same thing, two sources" templates with a 45° line.

## Decision
- **Declaration:** `Countries/<CC>/checks.json` (JSON Schema, read strictly at start-up like spec files): per check an
  id, title and description (English and Romanian inline), source A (the official one) and B, each
  `datasetId/indicatorId`, the level, the period rule (`latest` of each, both named), and the tests to run:
  `b-above-a` (B counts more than A), `a-only` (A > 0, B = 0), `b-only` (B > 0, A = 0), and a summary (totals, places
  with both, places agreeing exactly, Pearson r for information only).
- **Step:** `checks`, a dependent of the datasets it reads (ADR-0034, fingerprint from their versions, ADR-0038). A
  missing input is a warning issue and the check is skipped, never a silent pass.
- **Output:** `checks.json` at the data root (schema in `schema/`, credits of both sources): each finding with both
  periods, the counts per test and the places per test with both values. The build report gets one `info` issue per
  finding with its counts (code `two-source`), so the Data operations page lists them.
- **App:** the Data operations page shows the findings; the Dashboard gets a "Data checks" tile (counts, link to Data
  operations), reading `checks.json` only (never the 3 MB build report). Texts say "the two sources differ here", never
  "error"; both dates always shown; no colours of better/worse, no ranks.
- Later (wave 15+): a "Two sources" section on the place page from the same file.

Implementation (wave 13, agent C; within the decision above): the tests count only places with a value on both
sides; a side may sum several indicators of one dataset (`plus`: OSM schools + kindergartens against the ministry's
units, which include kindergartens); period rules `latest` and `latest-shared` (the latest period both agencies have).
Pearson r is in the summary for information only; the "same thing, two sources" correlation templates show no R² and
no "linear association" sentence.

## Consequences
- New source pairs need only a `checks.json` entry. The checks never change published values.
