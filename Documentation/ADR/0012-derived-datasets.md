# ADR-0012: Derived datasets computed from published datasets

**Status:** Accepted (2026-12-02)

## Context
Counts per place mostly show size; fair comparisons need ratios ("per 1,000 inhabitants") that combine datasets with
different sources, periods and licences. Every ratio must trace to the published values it came from. Computing in
the browser (logic repeated, nothing in the catalog) or inside source builders (couples sources) was rejected.

## Decision
A pipeline stage after the source datasets (`IDerivedDatasetBuilder`) reads the inputs as published (this build's
version, or the previous one with a warning) and publishes new datasets. `RatioDatasetBuilder`: numerator ÷
denominator × scale with a named period rule. County and national values are ratios of sums. A place without a
positive denominator gets no value and is reported. The dataset lists every input's sources and versions and the
period rule; each indicator has a `formula` shown next to the value. `--only <input>` rebuilds its dependents
(ADR-0034).

## Consequences
+ A ratio is a `ratio` spec file (ADR-0031); period rules have tests.
− A derived dataset inherits the most restrictive licence of its inputs (risk R-03; TEMPO now marked allowed).

## Amendments
- **2026-12-04, sums of lines, snapshot denominators, area.** An input may be a sum of indicators (`plus`), only for
  places with every line (`derived.missing-part`). `snapshotDenominator`: one denominator period for every numerator
  period (density). `ro-uat-area` measures ANCPI polygons in EPSG:3035 (ADR-0022); national sum checked against INS
  land fund (TEMPO AGR101B 2014: 238,390.71 km²; first build 238,393.88 km², +0.001 %).
- **2026-12-04, wave 13, signed sums.** `numerator`/`denominator` may be a signed sum of up to four inputs (no
  products, constants or conditions; risk R-14). A missing term leaves the place out; a negative result is kept only
  with `allowNegative`. Optional `toYear` and ratio-level `notes`.
