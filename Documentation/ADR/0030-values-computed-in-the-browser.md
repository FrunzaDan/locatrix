# ADR-0030: Values computed in the browser from published values, marked as computed

**Status:** Accepted (owner, 2026-12-04)

## Decision
Every value computed in the browser follows these rules:
- **Inputs**: only published values; never typed, configured or estimated. A coverage gap (ADR-0027) at an input
  gives no value.
- **Formula**: fixed, in words and symbols. A place is left out (and counted) when an input is missing or invalid
  (e.g. base ≤ 0 for % change).
- **Marking**: "(computed)" in axis label, table header, tooltip, reading, CSV header; the CSV adds the inputs, the
  formula, periods and counts left out. Never shown without a mark.
- **Flags** of the inputs are carried, each named with its period. **Credits** are the inputs'.
- **Reference**: the same computation on the country's published values, else the mean of the places shown.
- Kinds: % change, difference (unit or pp), per capita (population from `APP_CONFIG`), per km². Playing through time
  uses one fixed colour scale over the range. New kinds are added here.
- Pure functions with unit tests. The API (M2) must compute the same way.
