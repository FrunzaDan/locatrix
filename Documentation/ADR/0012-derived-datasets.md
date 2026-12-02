# ADR-0012: Derived datasets computed from published datasets

**Status:** Accepted (2026-12-02)

## Context
Counts per place (education units, later hospital beds, companies…) mostly show how big a place is. Fair
comparisons need ratios such as "per 1,000 inhabitants", which combine two datasets with different sources,
periods and licences. The rule "never show invented numbers" means every ratio must be traceable to the
published values it was computed from.

## Options
1. Compute ratios in the browser: no new artifacts, but every view would repeat the logic, and the formula,
   period pairing and gaps would not be in the catalog or the build report.
2. Compute them inside the source builders: couples unrelated sources, and `--only` would miss them.
3. A pipeline stage after the source datasets that reads the published artifacts and publishes new datasets.

## Decision
Option 3. `IDerivedDatasetBuilder` (`Locatrix.BusinessLogic/Derived`) runs after every source dataset and reads the
inputs as published (this build's version, or the previous one when an input is stale, with a warning).
`RatioDatasetBuilder` covers numerator ÷ denominator × scale with an explicit period rule. County and national
values are ratios of sums. A place without a positive denominator for the matching period gets no value and is
listed in the build report. The derived dataset lists the sources of all inputs (so licence badges carry
over), the input versions and the period rule in its notes, and each indicator carries an optional `formula`
in the catalog that the UI shows next to the value. `--only <input>` also rebuilds the datasets derived from it.

## Consequences
+ Adding a ratio is configuration (`DerivedDatasets.cs`), with tests for the period rule.
+ `formula` is an optional, additive catalog field: older readers ignore it, so the schema version stays 1.
− Derived datasets inherit the most restrictive licence of their inputs (until 2026-12-02 TEMPO's unconfirmed
  commercial terms applied to every per-inhabitant ratio; TEMPO is now marked allowed, R-03 mitigated).
