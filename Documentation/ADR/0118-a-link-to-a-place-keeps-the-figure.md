# ADR 0118: A link to a place keeps the figure

- Status: accepted (owner asked for it, 2026-12-23); choices marked assumed
- Builds on: ADR-0008 (state in the address), ADR-0078 (tabs of the place page), ADR-0084 (value details), ADR-0099 (scroll),
  ADR-0100 (connected data)

## Context

A place in a ranking, on a map or in a table opened the top of its page: the figure that made the reader click was in
another tab, several screens down. The other way round, connected data left the place behind.

## Decision

1. **`/places/<id>#value-<dataset>/<indicator>`** opens the place at that figure. The place page finds the tab from its own
   sections, so no caller names one, then adds `?tab=` to the address in place. Links are made by `placeLink(id, ref)` only.
2. **A figure without its own row** (a part of a bar) opens its dataset's table. A figure the place does not have opens the
   Overview, as a plain link does (assumed: no message).
3. **The row reached keeps the arrival colour while it has the focus**: the timed one ends about when a long scroll does.
4. **Where a link has no single figure it stays plain**: correlation views, Find with several conditions, neighbour chips,
   parents, search (assumed).
5. **Connected data keeps the place**: a related figure opens that place's own row, or its dataset when the place has no value.
   A pattern opens the correlation with the place picked out: `cplace=<geo id>`, 2D only. It leaves the address once the place
   is cleared or is not on the chart, and is not used for sensitive data, where picking out is off (ADR-0080).
6. **Value details link to both maps**, Explore and God's Eye, at the value's period and place; not for a level without
   boundaries.
7. **"Top 10 %" and "bottom 10 %" open their own list** in Stands out (`#place-stand-out-top`, `#place-stand-out-bottom`).

## Consequences

- `value-<dataset>/<indicator>` is now a public address: a renamed indicator falls back to its dataset or the Overview.
- A new list of places ranked by one figure must pass that figure to `placeLink`, and its template must bind `[fragment]`.
- Back within a page had to return the reader to the link they followed: ADR-0099, amended.
