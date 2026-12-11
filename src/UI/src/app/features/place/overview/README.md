# Place page: Overview tab

The place page's default tab (tabs: `../place-tabs.ts`, ADR-0078). Every value here is one the category tabs show in
full. Only the % change of "What changed" is computed (Explore's formula), and the page says so.

## Loading

- The map is `@defer (when active())`: a page opened on another tab loads no map. The trend chart is
  `@defer (on viewport)`, so ECharts (about 200 kB gzipped) loads only on scroll. A dataset over 1 MiB is published
  per year (ADR-0009), so the map loads only the year it shows.
- `neighbour-bars/` and `distribution/` read the map's `valuesShown` output, so nothing is fetched twice.

## The picks (`place-overview.ts`)

- `overviewScore`: null for an ancestor's, sensitive or categorical (`isRanked`), modelled or band-bound value, or one
  without a latest value. Else: population concept +8, a direction +4, a rate or share (`isRate`: %, "per", "/") +2,
  ≥ 5 points +1, latest within 3 years +1. `keyMetrics`: best-scored rows of a section, one per dataset, at most 3,
  ties in page order. The category page and Side by side reuse this rule.

## Map (`place-overview-map.*`) and time (`place-overview-time.ts`)

- Inputs: `place` (its level needs boundaries), `indicator` (null: outlines only), `keepQuery`, `suspended`.
  Output: `valuesShown` (`{ period, values }`). Cooperative gestures: page scroll never zooms the map.
- Boundaries as `/embed/map` (PMTiles when `boundaryTiles`, else GeoJSON; a tile error falls back to GeoJSON).
  Camera: the place's box grown 60 % each side, at least 0.3° (`neighbourhoodBox`).
- The period player: while the next period loads, the last frame stays drawn (`heldFrame`); the next newer period is
  prefetched (`prefetchPeriod`). A play holds one colour scale over its range (`playScale`) and pauses when the map is
  out of view (`suspended`). Reduced motion: steps only.

## What changed (`changes/place-changes.ts`)

- Candidates: every pair of neighbouring published values of the key values. Left out and counted, in this order: the
  later value marks a `seriesBreak`; either value has any other flag; periods not consecutive in the dataset's
  `temporalResolution` (`consecutivePeriods`); the earlier value ≤ 0.
- Change: `percentChange` ((b − a) / a × 100). At most 8, at most 2 per dataset, ranked by |% change| with the newest
  move of each value weighted 1.25× (`LATEST_BONUS`); the shown change is never altered.
- Colour: with a better side green better / red worse; without, green higher / ochre lower, never red.

## Distribution (`distribution/`)

- Beeswarm in one `<svg>`: `stackDots` uses a grid of cells one diameter wide (O(n log n), 3,200 places in about
  100 ms). If dots cannot clear each other inside the height cap they overlap and the card says so.
- Colours: the place in the brand colour, its parent's places `categoricalColor(1)`, others grey (the map above says
  better or worse). Ranked values only, at least three places.
