# Products/Ratios: ratios of indicators

The `ratio` spec kind (ADR-0012): numerator and denominator are one indicator or a signed sum, and the formula shows
every term. A ratio inherits its inputs' sources and licence (ODbL for OSM inputs).

## Breaks in the series

A flag an input marks `seriesBreak` passes to the ratio by itself, from the numerator and the denominator, through sums
too (ADR-0106; `RatioFlags`). No spec names it.

- A denominator's break sits on the place's first value divided by that period: the value of 2011 for a stock at the end
  of 2011 over the population of 1 January 2012, the first quarter of a year. A `snapshotDenominator` passes none.
- A value holds one code. Flags that meet are joined, breaks first (`definition_changed+small_group`), as Eurostat's `be`:
  the label says both and the catalog gives the code every mark, so the value is not ranked and no change crosses it.
- `derived.break-without-value` (warning): the ratio has no value in the year of a break, so nothing says it is there.
- One code with two meanings among the inputs stops the dataset: rename one in its spec.

## Impossible values

A ratio with `maxValue` (a share of residents: 100) leaves out every result above it and names each one
(`derived.above-maximum`); nothing is capped.

## Known source defects

- Any other numerator flag (OSM `unmapped`, `p`) is carried only if the spec's `carriedFlags` names it (others are
  reported: `derived.flags-not-carried`).
- Eurostat flags the break of the population of 1 January (`demo_r_gind3`) at 2012 for counties and regions, where it
  shows (Bacău -14 %), and at 2013 for the country, where no step shows. Both are carried as given.
- Per-inhabitant ratios come in pairs: per resident (Eurostat `ro-population-nuts3`) and per inhabitant by domicile
  (INS `ro-population-uat`); see [Ckan](../../Sources/Ckan/README.md).
- Towns-only TEMPO matrices give ratios without counties and country; see
  [Ins/Tempo](../../Countries/RO/Sources/Ins/Tempo/README.md).

Adding: a spec of kind `ratio` in `Countries/<CC>/Specs/<category>/`, notes in both languages. No code.
