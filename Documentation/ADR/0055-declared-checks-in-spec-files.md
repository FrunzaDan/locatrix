# ADR-0055: Declared checks in dataset spec files

**Status:** Proposed, implemented in wave 17 (2026-12-05, `Roadmap/history.md` "Wave 17"). Roadmap "Open work: declared checks"
(old workstream B2); amends ADR-0031.

## Context
- Each builder writes its own checks (sums against the source's total, ranges, repeated periods). Spec-file kinds
  (`tempo-locality`, `tempo-county`, `eurostat-regional`, `ratio`, `point-count`) check little beyond their shape, so a
  publisher's layout change can pass silently (R-02).

## Options
1. Keep checks in C# per builder. 2. **An optional `checks` block in a spec, run by one checker after the builder.**

## Decision (proposed)
- Option 2. `checks` may declare: `sumsTo` (the UATs of a county sum to its row, the counties to the country, within a
  tolerance), `range` (min/max per indicator), `coverage` (at least N places per level and period), `noRepeatedPeriod`.
- One `SpecChecks` runner after each spec builder; a failed check is a build-report issue naming the dataset,
  indicator, place and period. Severity is declared per check; **warning by default**, so no dataset goes stale on the
  first run. A check that fails on today's data is reported, not loosened silently.
- Bespoke builders keep their own checks; they may call the same runner.

## Consequences
- The spec schema (`dataset-spec.schema.json`) grows one optional block; existing specs stay valid.
- The first run lists real source defects; each goes to the build report and the owner sees them on Data operations.

## Implementation (wave 17 K, 2026-12-05)
- `checks` on `tempo-locality`, `tempo-county`, `eurostat-regional`, `ratio`: `sumsTo`, `range`, `coverage`,
  `noRepeatedPeriod`, `comments` (reviewers only). `Specs/SpecChecks.cs` runs in `PipelineRunner` after each builder,
  before publishing; values are never changed. Sums compare only where every part has a value (the rest one info
  issue); coverage looks only within the level's own span; all-zero periods pass the repeated-period rule.
- 113 of 114 spec files declare checks; GDP and GVA not to the country (Eurostat's total includes Extra-Regio).
  First run: 42 warnings in 13 datasets; 5 went published → partial on real source defects (owner question 5).

## Amendment (wave 21, 2026-12-07)
- Code builders may declare the same checks through `IDeclaresChecks` (`Core/Specs`), run by the same `SpecChecks.Run` after the builder; the `ro-turnout-*` builders declare `range` 0-100 (warning, one issue per dataset naming counts per year, the farthest value and the ten farthest places; values stay as AEP publishes them). `gtfs-static` has the full `checks` block; `points` has `range` only, over its number properties, run on the overlay's features (no periods or levels). A declared check that fails today is dropped and reported (`ro-wastewater-agglomerations`: `secondary` has -24.31 to 1.2).
