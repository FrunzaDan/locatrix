# ADR-0055: Declared checks in dataset spec files

**Status:** Proposed, implemented in wave 17 (2026-12-05). Amends ADR-0031. Roadmap "Open work: declared checks"
(old workstream B2).

## Context
- Bespoke builders write their own checks; spec-file kinds checked little beyond shape, so a publisher's layout change
  could pass silently (risk R-02).

## Decision
- An optional `checks` block in a spec, run by one checker (`Core/Specs/SpecChecks.cs`) after the builder and before
  publishing: `sumsTo` (UATs sum to their county, counties to the country, within a tolerance), `range` (min/max per
  indicator), `coverage` (at least N places per level and period), `noRepeatedPeriod`, and `comments` (for reviewers).
- A failed check is a build-report issue naming dataset, indicator, place and period; severity per check, **warning
  by default**. Values are never changed. A check that fails on today's data is reported, not loosened silently.
- Sums compare only where every part has a value (the rest is one info issue); coverage looks only within the level's
  own span; all-zero periods pass the repeated-period rule.

## Consequences
- `dataset-spec.schema.json` grows one optional block. The first run (wave 17) gave 42 warnings in 13 datasets; 5
  went published → partial on real source defects. GDP and GVA do not sum to the country (Eurostat's total includes
  Extra-Regio).

## Amendment (wave 21, 2026-12-07)
- Code builders may declare the same checks through `IDeclaresChecks` (run by the same `SpecChecks.Run`); the
  `ro-turnout-*` builders declare `range` 0–100 (warning; values stay as AEP publishes them). `gtfs-static` has the
  full block; `points` has `range` only, over its number properties. A declared check that fails today is dropped and
  reported (`ro-wastewater-agglomerations`: `secondary` has −24.31 to 1.2).
