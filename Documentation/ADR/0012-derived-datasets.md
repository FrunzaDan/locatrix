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
+ Adding a ratio is configuration: a `ratio` spec file in `Countries/<CC>/Specs/` since ADR-0031 (was `DerivedDatasets.cs`),
  naming one of the period rules in `Specs/RatioPeriods.cs`, which have tests.
+ `formula` is an optional, additive catalog field: older readers ignore it, so the schema version stays 1.
− Derived datasets inherit the most restrictive licence of their inputs (until 2026-12-02 TEMPO's unconfirmed
  commercial terms applied to every per-inhabitant ratio; TEMPO is now marked allowed, R-03 mitigated).

## Amendment (2026-12-04): sums of lines, snapshot denominators, area from boundary polygons
- **Sums of lines.** An input may be the sum of several indicators of one dataset (`InputIndicator.Plus`): budget lines
  such as the VAT amounts of chapter 11.02, whose set changes from year to year. For each period the sum uses the lines
  that dataset has in that period, and only for places that have all of them; a place lacking one gets no value and is
  reported (`derived.missing-part`), never summed from fewer parts. A period without the first line has no sum (subsidies:
  the 2006 table has no column). Sums carry no flag.
- **Snapshot denominators.** A ratio may divide every accepted numerator period by a denominator with exactly one
  period (`RatioDefinition.SnapshotDenominator`, spec `snapshotDenominator`; more than one fails the step): population density divides the
  population of each year from 2011 by today's area.
- **Area from boundary polygons** (`ro-uat-area`, `Datasets/UatAreaBuilder`, a source builder, not a ratio): ANCPI's
  full-resolution UAT polygons projected with `Geography/Laea3035` (equal-area, ADR-0022) and measured; county and
  national values are sums. It is Locatrix's measurement of the published boundary, not an official surface, so the
  build report compares the national sum with INS's land fund (TEMPO AGR101B, 2014: 238,390.71 km²; first build
  238,393.88 km², +0.001 %). The period is the year ANCPI last edited the layer. No separate ADR: the projection was
  decided in ADR-0022 and the rest is a period rule, stated in the dataset notes.

## Amendment (2026-12-04, wave 13 plan 04h; accepted by the owner 2026-12-04): signed sums in ratio specs

Research 07 (`correlations.md` §4) lists derived indicators that are not a plain A ÷ B: the absent-population share
((domicile − census residents) ÷ domicile × 100), natural change per 1,000 ((births − deaths) ÷ population × 1,000),
net domicile migration per 1,000, pupils per school-age child (pupils ÷ (age 5–9 + 10–14 + 15–19)).

- A ratio spec's `numerator` and `denominator` may each be one input (as today) or a **signed sum** of up to four
  inputs (`{"sum": [{"input": …}, {"input": …, "sign": -1}]}`), all with the same period rule. Nothing else: no
  products, no constants other than `scale`, no conditions (roadmap risk R-14, "no home-made language").
- A place is left out (and counted in the build report) when any term is missing; a negative result is kept only when
  the spec says `allowNegative` (natural change, net migration, absent share; ADR-0035 has the same flag).
- The formula text in the catalog names every term. Flags: a term's flag is carried only when listed in
  `carriedFlags`, as before.

Implementation (wave 13, agent D; within the decision above): terms are `RatioTerm(Input, Sign)` in a `RatioOperand`
(2–4 terms; the loader refuses a sign other than ±1, a nested sum, a repeated term, and a subtracted term when the
formula has no '−'). Issues: `derived.missing-term` (warning, a place lacking a term), `derived.term-no-period` (info,
once per period only some terms have), `derived.negative` (warning, value left out) / `derived.negative-kept` (info,
with `allowNegative`). Two optional fields were added: `toYear` (with `fromYear`, bounds the periods; used where the
denominator exists for one year only) and ratio-level `notes` (published after the formulas, naming both periods).
