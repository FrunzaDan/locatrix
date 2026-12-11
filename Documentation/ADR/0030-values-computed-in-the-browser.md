# ADR-0030: Values computed in the browser from published values, marked as computed

**Status:** Accepted (owner, 2026-12-04: "% change between two periods computed in the browser and marked as
computed"). Complements ADR-0012 and the rule "never show invented numbers".

## Context
Readers ask about change between two periods of their choice: thousands of pairs, nearly all never viewed, too many
to publish (ADR-0012 style). Computing in the browser and showing the result like a published value would hide that
Locatrix computed it.

## Decision
Every value computed in the browser follows these rules:
- **Inputs**: only published values of the same dataset, indicator and place; never typed, configured or estimated. A
  coverage gap (ADR-0027) at either input gives no value.
- **Formula**: fixed, in words and symbols. % change = (b − a) / a × 100; a place is left out (and counted) when a
  value is missing or a ≤ 0.
- **Marking**: "(computed)" in axis label, table header, tooltip (both periods and values), reading, CSV header; the
  CSV adds both inputs, the formula, periods and counts left out. Never shown without a mark.
- **Flags** of the inputs are carried, each named with its period. **Credits** are the inputs'.
- **Reference**: the same computation on the country's published values, else the mean of the places shown.
- Pure functions in `utils/` with unit tests; new kinds are added here by amendment.

## Consequences
+ Change questions on any indicator without new artifacts; every computed value is traceable.
− Problems are reported in the view, not the build report; the API (M2) must compute the same way.

## Amendments
- **2026-12-04, wave 11 (owner: "yes, your recommendations").** Three more kinds under the same rules: change maps
  (% change on the map, coloured against the country's change); per capita (value ÷ population × k, `aggregation: sum`
  only, population from `APP_CONFIG.countryContent.populationIndicators` of the same or latest earlier year, k 1,000 or
  10,000 named in the label); per km² (÷ the level's area indicator). Playing through time is not a computation but uses
  one fixed colour scale over the range ("one scale for <first>–<last>").
- **2026-12-04, wave 13, difference view.** value(b) − value(a) in the indicator's unit (percentage points for
  percentages), `values=diff&from=<period>`, for `aggregation: none` and modelled indicators (ADR-0041); % change stays
  the only change view for sums and is no longer offered for modelled indicators.
