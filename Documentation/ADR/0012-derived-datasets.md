# ADR-0012: Derived datasets computed from published datasets

**Status:** Accepted (2026-12-02)

## Decision
- A pipeline stage after the source datasets reads its inputs as published (this build's version, or the previous
  one with a warning) and publishes new datasets (a `ratio` spec file, ADR-0031).
- Ratio = numerator ÷ denominator × scale with a named period rule. County and national values are ratios of sums. A
  place without a positive denominator gets no value and is reported.
- Numerator/denominator may be a signed sum of up to four inputs (no products, constants or conditions); a sum only
  for places with every term. A negative result is kept only with `allowNegative`.
- The dataset lists every input's sources and versions and the period rule; each indicator has a `formula` shown
  next to the value. A derived dataset inherits the most restrictive licence of its inputs.
