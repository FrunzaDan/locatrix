# ADR-0015: Map colours say better or worse than a reference

**Status:** Accepted (2026-12-02). Amended by ADR-0097.

## Decision
- `IndicatorDefinition.direction`: `higher-is-better` | `lower-is-better`, set in the pipeline only where one side is
  widely accepted as better or a cited target says so. On totals only `lower-is-better`, for something bad in itself
  (ADR-0097; before: refused on totals). Changed only by a reviewed code change.
- Every map is compared with a reference: a rate with its national value; a total, or a rate with none, with the mean
  of the places shown. Colours are the app-wide `RATING` scale (dark red worst → yellow equal → dark green best); grey
  = no data. Classes on each side are quantiles of the distance to the reference, so every break comes from the data.
- Without a direction: green above, yellow below, never red; words say "Higher / Lower than …". Red only where a
  direction or a cited limit says worse.
- A map of two indicators uses the same scheme (owner, 2026-12-21; before: a pink and blue grid): one indicator gives
  the hue, by its direction or yellow to green without one, and the other makes it darker; when both have a direction,
  dark red = both worse, dark green = both better.
- Colour never carries meaning alone: legends, tooltips, panels and CSVs say better/worse in words.
- Ranks follow the direction: rank 1 = best; otherwise rank 1 = highest.
