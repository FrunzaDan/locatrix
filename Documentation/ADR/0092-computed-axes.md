# ADR-0092: Computed axes: a difference, a ratio or a share of two indicators

**Status:** Proposed (relations wave, 2026-12-17). Builds on ADR-0030 (computed values), ADR-0063 (examples).

## Context
Some of the clearest signals in the data exist only between two indicators: the turnout of two ballots of one day,
voters registered per census resident, a census group as a share of the table's total. Census identity tables are
published as counts, so no identity share can be correlated today.

## Decision
- An axis of the 2D and 3D tabs may be computed in the browser from its indicator A and a second indicator B of the
  same level: `minus` (A − B, one unit), `over` (A ÷ B), `share` (A ÷ B × 100). URL `xop`/`xwith`/`xwithperiod` (and
  `y…`, `z…`); examples `combine: {op, with, period?}` (`ContentAxis.Combine`), checked by the content step.
- The axis is labelled with its formula and "computed in the browser", both sources credited, in CSV and image notes.
  A place lacking either value has none; B = 0 has none for `over` and `share`.
- Examples may also give `xFrom` (X as a % change), as `yFrom`.

## Consequences
- Identity shares are also published as a derived dataset (`ro-census-2021-identity-shares`), divided by each table's
  own total, so they enter links and relations; the computed axis covers every other pair.
