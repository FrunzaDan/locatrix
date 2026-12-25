# Two-source checks (ADR-0042)

Read when: two sources count the same thing and you compare or publish the difference.
Last verified: 2026-12-25, 1c49b69d

## What it is

Where two published sources count the same thing (e.g. schools: ministry vs OSM; accommodation: INS vs SITUR; firms:
MF vs INS, Eurostat vs ONRC), the `checks` step compares them per place and reports where they disagree. A finding is
a source problem, never a value or a rank: shown on Data operations, the dashboard and the place page.

## Key files / paths

- `Countries/<CC>/checks.json` (schema `Core/Specs/checks.schema.json`): per check sides `a`/`b` (dataset, indicator,
  optional `plus`, level), period rule `latest` | `latest-shared`, texts `{en, ro}`.
- `Products/Checks/`: `ChecksLoader` (strict; a bad file stops the CLI), `TwoSourceCheck`, `ChecksStep` (a dependent
  of its inputs).
- Artifact `checks.json`: `findings[]` with summary (totals, places with both, agreeing, `pearsonR?` for information)
  and `tests[]` (`b-above-a`, `a-only`, `b-only`), credits, texts. Rewritten only when content changes.
- Web: `features/dashboard/data-checks-tile`, `features/admin/two-source-checks`, `shared/analytics/two-source-checks.ts`,
  area `checks`; place page "Two sources" (loads `checks.json` near the viewport or on print).

## How it works

- Tests count only places with values on both sides; one info issue `two-source` per finding; a missing input warns
  (`two-source.missing_input`) and skips the check. A `b-only` place is also `b-above-a`.
- Correlation's "same thing, two sources" examples draw a 45° line ([web-correlation](../web/web-correlation.md)).
