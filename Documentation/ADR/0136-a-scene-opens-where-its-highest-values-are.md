# ADR 0136: A scene without an area opens where its highest values are

- Status: Accepted (owner, 2026-12-27)
- Builds on: ADR-0043 (scenes), ADR-0048 (sensitive data), ADR-0099 (the reader's own moves win)

## Context

A scene may name a `place` or a `bbox`; none does. Six of the seven are drawn by municipality, which the map shows only from
zoom 8, so all six opened on the middle of the country whatever they ask.

## Decision

1. **One rule for every scene that names no area and is drawn at the finer level**, computed in the browser from the published
   values it shows (`features/gods-eye/scenes/scene-frame.ts`): the map goes to the county with the most municipalities
   - in the highest tenth of the fill, or
   - with a second indicator, in the highest fifth of both.
2. A tenth or a fifth is never more than that: equal values that do not all fit are left out. Values with a flag (gaps, small
   groups) do not count, nor do places without a value. A tie goes to the published order. Under 3 municipalities, or under 20
   values, there is no area.
3. **The banner says it in one neutral sentence** ("Framed on Ilfov, with 28 municipalities in the highest tenth of the country by
   this indicator.") with "Show the whole country". Never worst or best, never a cause.
4. A scene's own area wins. A link's `view=` or `place=` keeps its camera; a link with neither is framed. If the reader moves the
   map or chooses something before the values arrive, the map stays.
5. Sensitive or categorical data, computed values (`values`) and no area found: the whole country, as before. A scene by county
   always shows the whole country.

## Consequences

- Nothing new is published and the address has no new part: the camera is in `view=` as always.
- The camera waits for the values, then flies once; before, it moved at once.
- The rule counts, so a county with many municipalities is found more easily, and it reads high values only: "The register and the
  map" asks where two counts differ, and opens where both are high. A scene that needs another area names its `place`.
- On the data of 2026-12-26: Water's edge Suceava (21), How far to care Teleorman (18), The register and the map Brașov (8), Air
  we breathe Ilfov (28), Public money, per person Teleorman (23), Where firms are born Cluj (42).
