# Place page: Overview tab

The place page's default tab (tabs: `../place-tabs.ts`, ADR-0078). Every value here is one the category tabs show in
full. Only the % change of "What changed" is computed, and the page says so.

- The map is `@defer (when active())`; the trend chart `@defer (on viewport)`.
- One figure (`place-figure.ts`, ADR-0121): `?figure=<dataset>/<indicator>`, picked in the neighbours card or with a map
  button, is what the map, the neighbours, the distribution and the trend show (`mapRow`). None: the population.
- `overviewScore` (`place-overview.ts`): null for an ancestor's, sensitive, categorical, modelled or band-bound value.
  Else: population +8, a direction +4, a rate or share +2, ≥ 5 points +1, latest within 3 years +1. One row per dataset
  and per `concept`; the figures of the content
  view `key-values` come after the populations (ADR-0127). The category page
  and Side by side reuse this rule.
- Understand this place (`themes/`, ADR-0100): picks rows the tabs already show, by the rules in `place-themes.ts`; shown
  only where the catalog names a knowledge file. Its question is a written correlation example, not the strongest link. The theme shown is the address's `topic`.
- What changed (`changes/place-changes.ts`): pairs across a `seriesBreak`, another flag, non-consecutive periods or an
  earlier value ≤ 0 are left out and counted. With a better side green better / red worse; without, green higher /
  ochre lower, never red.
- Distribution (`distribution/`): ranked values only, at least three places. Its line is the map's own reference, in every period.
