# ADR-0098: Crime and justice are coloured better or worse

**Status:** Accepted (owner, 2026-12-21). Amends ADR-0048 (sensitive indicators have no direction) and ADR-0097.

## Context
ADR-0048 drew every sensitive indicator in neutral violet. The owner: "crime and justice should not stay violet, mark them
positive/negative".

## Decision
- A `justice` indicator must have a `direction`; the loader refuses one without. `identity` and `civic` still may not.
- All 21 are `lower-is-better`: offences by type, victims of domestic violence, people convicted, offences solved.
  "Offences solved by the police" too: INS publishes its rate as the offence rate ("rata infracționalității"), and
  Eurostat's figures by type are the same count for Romania, so the two cannot have opposite colours.
- Colours and words follow ADR-0097: rates better or worse than the country, totals red above the average and green below.
  Web: `hasBetterSide` / `hasNeutralColours` (`indicator-traits.ts`); violet only where `hasNeutralColours`.
- Correlation, "above or below the trend": the places named on the chart are red above and green below for a justice Y.
- **Unchanged** from ADR-0048: no rank, movers, KPIs or stand-outs; the two fixed notes (counts measure the activity of
  the police and courts; an indictment is not a conviction); never paired with identity or civic data; counts only.

## Consequences
- A county whose police solve or record more is redder. The note beside every map says so.
