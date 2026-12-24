# ADR 0121: One figure on a place's Overview, picked in the neighbours card

- Status: accepted (owner asked for it, 2026-12-23); choices marked assumed
- Builds on: ADR-0078 (tabs of the place page), ADR-0099 (what moves the page), ADR-0118 (links that keep the figure)

## Context

"Next to its neighbours" showed the value on the map: the population, until the reader found a map button elsewhere on the page.
The choice was not in the address, was lost on reload, and the trend chart beside the card stayed on the population.

## Decision

1. **A picker in the card** offers every figure of the place that the map can draw: its own latest values. Sensitive and
   categorical values are left out, as size does not order them (ADR-0048), and so are a county's values on a town's page.
2. **One figure for the Overview**: the map, the neighbours, "among all places" and the trend show the same one, whether it was
   picked in the card or with a map button. A picked figure with one period has no trend, so that chart is left out.
3. **The address names it**: `?figure=<dataset>/<indicator>`; the default (the population) is not written. It replaces the
   address in place, and the page does not move (a map button still brings the map into view).
4. **Another place opened from the map keeps the figure.** A place without a value for it says so and shows its default.
5. **Compare on each neighbour** opens the figure of the two places over time (Analytics), not the side-by-side tab: that tab
   shows key values, which may not include the figure (assumed).
6. Neighbours without a value are named; flags stand beside the values. Every bar has the same scale and full length.

## Consequences

- A new part of the Overview that shows one figure reads `mapRow()`; it does not keep a choice of its own.
- The Around tab keeps its plain list of neighbours with "Compare" side by side.
