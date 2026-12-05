# ADR-0055: Declared checks in dataset spec files

**Status:** Proposed (2026-12-05, wave 17 plan `agent-plan-2026-12-05b.md`). Roadmap "Open work: declared checks"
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
