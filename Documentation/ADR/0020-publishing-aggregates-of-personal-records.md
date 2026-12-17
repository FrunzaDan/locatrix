# ADR-0020: Publishing aggregates of personal records

**Status:** Accepted (owner, 2026-12-03)

## Decision
Applies to every source published as one row per person (pseudonymised is not anonymous):
- **Totals only**: counts per UAT, county and country and rates/means from them. No person codes, per-institution rows
  or breakdowns by sex or area. Parsers reduce records to tallies as they read.
- **Threshold 10**: a value is withheld when its group has fewer than 10 persons, at every level.
- **Secondary suppression**: where a county has exactly one hidden group for a base, its published UAT with the
  smallest group is withheld too.
- Withheld values show as "no data"; the build report counts them per year and level (`privacy.withheld`). County
  and national totals count everyone, so UAT values do not add up (stated in notes).
- A new breakdown must reapply threshold and secondary suppression. Changing `MinCandidates` needs a new decision.
