# ADR-0097: More of a bad thing is never green, totals included

**Status:** Accepted (owner, 2026-12-21). Amends ADR-0015 (directions were refused on totals).

## Context
Totals could not have a direction, because a bigger place has more of everything. So the map of divorces was dark green
where there were most, and so were deaths, unemployed people, firms' losses and road accidents: about 120 indicators.
The owner: "generally on positive stuff greener and negative stuff redder".

## Decision
- An indicator that measures something bad in itself (deaths, divorces, unemployment, losses, debts, firms closed,
  accidents, fires, extreme heat, people leaving) is `lower-is-better`, rate or total. A cited reference is no longer
  required for that; a cited target still is (ADR-0057).
- A total takes only `lower-is-better`: where more is good, higher is green already. `IndicatorChecks` refuses the other.
- **Rates** say better or worse and rank 1 is the best, as before.
- **Totals** change colour only: red above the average of the places, green below. Words stay "higher" and "lower",
  arrows stay, ranks stay "5th highest" (web `ReferenceSense` `burden` and `rankDirection`; pipeline
  `PlaceDatasetEntries`). Per inhabitant, and in changes over time, size is out of it: better or worse again.
- **No better side** (yellow low, green high): age structure, buildings by age, diesel cars, inactive people (children
  and pensioners too), temperature, rain, spending and taxes. Identity and civic data keep ADR-0048: no direction,
  violet; crime and justice are red when high since ADR-0098.
- `BadThingsAreNotGreenTests` reads the published catalog and fails when an indicator named after something bad has no
  direction and is not listed there with a reason.

## Consequences
- Big counties are red on totals of bad things; the per-inhabitant dataset or view is the fair comparison.
- The test knows words, not meaning: a bad thing with a new name still needs a reviewer.
