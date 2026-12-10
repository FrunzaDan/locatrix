# Place page: Overview tab

The place page's default tab (2026-12-09; tabs: `../place-tabs.ts`, ADR-0078). Everything here is a value the
category tabs show in full; only the % change of What changed is computed (Explore's formula), and it says so.

## place-overview

`lx-place-overview` (`place-overview.component.*`): the hero (the map and "At a glance": population and area from the
catalog `concept`, the parent, how many places the values rank among, places inside, neighbours, stand-outs), the
headline KPIs when the catalog features some for the level, "Where it ranks", the longest key series as a line chart,
non-sensitive full bars, and a card per category. The page passes the views it already built (`SectionView`,
`StandOutView`); a "Map it" button sets the map's indicator (`mapRow`, a `linkedSignal`: the population, else the first
ranked key value). The map is `@defer (when active())`, so a page opened on another tab loads no map; the trend chart is
`@defer (on viewport)`, so ECharts (about 200 kB gzipped) loads only when the reader scrolls to it. The map colours
one year: a dataset over 1 MiB is published per year (ADR-0009, 2026-12-10), so it loads that year only.

Child sections (each its own component for the style budget):

- `stat-strip/` "In numbers": how many values, categories and datasets have a value here (a ring for the share of
  published datasets), how many values sit in the top and bottom tenth; links to the Stands out and Data tabs.
- `fingerprint/` "Fingerprint": every ranked value as a dot on a 0–100 lane per category (`fingerprint()`), the top
  and bottom tenths shaded, counts with toned triangles; dots are plain spans with a title.
- `neighbour-bars/` "Next to its neighbours": the map's value for the place and its neighbours as bars
  (`neighbourBars()`, from the map's `valuesShown` output, so nothing is fetched twice).
- `trend-tiles/` "Over time": key values with the longest series (`trendTiles()`, ≥ 3 points): first and latest
  value (each with its `lx-value-flag`), a sparkline, and an arrow for the direction only. The sparkline
  (`shared/charts/sparkline/`, ADR-0080 idea 3) breaks at a `seriesBreak` flag with a dashed tick, leaves a gap for a
  period the dataset's frequency expects (said under it: "No value for 2020"), and hollows another flagged value.
- `changes/` "What changed" (UX wave 6, ADR-0080): see its section below.
- On a phone (≤ 600 px, UX wave 4): In numbers in two columns, Over time one sideways row snapping per tile (a swipe
  there scrolls the row, never changes tab), Fingerprint rows tighter.

## place-overview.ts (the picks)

- `overviewScore`: null for an ancestor's, sensitive or categorical (`isRanked`), modelled or band-bound value, or one
  without a latest value; else population concept +8, a direction +4, a rate or share (`isRate`: %, "per", "/") +2,
  ≥ 5 points +1, latest within 3 years +1.
- `keyMetrics`: the best-scored rows of a section, one per dataset, at most 3, ties in page order.
- `rankProfile`: per category the first key value with a percentile (the "Where it ranks" rows).
- `glanceRows`, `featuredTrend` (a population first, else the longest series ≥ 5 points), `overviewCompositions`.

## rank-plot

`lx-place-rank-plot` (`rank-plot.component.*`): one row per value, a 0–100 track (quartile ticks, median line), a dot
at the place's percentile in the colour of the value's comparison (`lx-verdict-*`, the accent without one), the value
(linked to Explore), period, percentile and rank in words; the drawing is `aria-hidden`. `pickable` adds a map
button (`aria-pressed`). Used on the Overview, the Stands out tab and at the top of each category tab.

## place-overview-map

`lx-place-overview-map` (`place-overview-map.component.*`, pure helpers in `place-overview-map.ts`): a compact map
(360 px high, 280 px on narrow screens) of one place among the places of its level around it, drawn with
`lx-choropleth-map`. Messages: area `placeMap` (`src/locale/placeMap.ro.xlf`).

Inputs: `place` (its level must have boundaries, else nothing is drawn); `indicator` (`{ datasetId, indicatorId }`,
coloured on Explore's scale, red only for worse; null: outlines only); `keepQuery` (params kept on a click). Output:
`valuesShown` (`{ period, values }` drawn). Cooperative gestures: a page scroll never zooms the map.

How it works:

- Boundaries as `/embed/map`: PMTiles when `catalog.boundaryTiles(level)` (framed from the bounds file), else the
  GeoJSON (framed from the polygon, `featureBounds`); a tile error falls back to the GeoJSON.
- Camera: the place's box grown 60 % on each side and to at least 0.3° (`neighbourhoodBox`), so its neighbours show;
  the country's `bbox` when the place has no box. A new place (or N / P) flies there with `fitBox`.
- A click (or Enter on the focused map) on another place navigates to `/places/<id>?<keepQuery>`; N / P pick out a
  place and fly to it without leaving the page; "Reset view" goes back to the page's place.
- Under the map: what colours it ("Coloured by <indicator> (<period>)" or "<Places> around <place>"), a one-line
  legend (`compactLegend`: better/worse or higher/lower in words with icons, the value range, or the categories;
  no data; coverage gaps), the sources (`lx-source-chip`) and links to God's Eye (`godsEyeLink`) and Explore
  (`exploreLink`) with the place selected.
- Loading: a map skeleton over the frame; the map fades in when its data is there (no motion under reduced
  motion). An error in the boundaries or values shows the error state.

## Time on the map (UX wave 4, area `overviewTime`)

Under the map, `lx-period-player` (`shared/ui/period-player/`, as Explore) steps the map's period through the
indicator's published periods at the level (`periods`, latest first); the caption, the neighbour bars ("in 2023", they
listen to `valuesShown`) and the legend follow. Pure helpers in `place-overview-time.ts`: `periodShown`,
`prefetchPeriod` (the next newer period is fetched while the reader looks), `heldFrame`.

- The period asked for (`period`) may run ahead of the one drawn (`shownPeriod`): the last frame of the same
  indicator stays drawn while the next loads, with a small ring after the caption (no skeleton, never blocking).
- Play, as Explore: the player loads the years first (progress bar, cap `PLAY_CAP`), then one colour scale over the
  range played (`playScale`: its values and reference) holds until the reader picks a period; the end stops it.
  Keys: Space, left and right arrows. Reduced motion: no play, steps only (the player's own rule).
- Pauses on a hidden browser tab (the player) and when the map is scrolled out of view (`IntersectionObserver`
  -> the player's `suspended` input). Messages: area `overviewTime`.

## distribution (UX wave 6, ADR-0080, area `placeDistribution`)

`lx-place-distribution` (`distribution/`, pure layout in `place-distribution.ts`): "Among all places", every place of the
level as a dot on the value the map shows (the map's `valuesShown`: its period, so "Map it" and the time player move it).
Inputs: `place`, `values`, `view` (the map's row), `period` (raw, "2023"), `parent` (`{ id, name }`).

- A beeswarm in one `<svg>` (`aria-hidden`), one `<circle>` per place, no per-dot component. `stackDots` takes dots in
  order of x and gives each the free spot nearest the axis, looked up in a grid of cells one diameter wide (O(n log n);
  3,200 places in about 100 ms). The radius shrinks to a floor; if dots still cannot clear each other inside the height
  cap (120 px each side, 76 px on a phone), they overlap and the card says so. x comes from `stripLayout`, so far-out
  values sit in the squeezed ends after a dashed break, with a line in words.
- The place: a larger ringed dot in the brand colour with its name; its parent's places in `categoricalColor(1)`; every
  other place a quiet grey (the map above says better or worse, so the strip keeps its colours for "this place" and
  "its parent's places"). The legend names all three. The reference line is `indicatorReference` as the map's scale
  (the country's value of a rate when the map shows the place file's latest period, else the average of the places).
- Pointer: `nearestDot` (binary search on x, reach 8 px, 14 px for a finger) names the place in a tip; a click opens its
  page (`placeLink`, Overview is the default tab). Touch: the first tap names, the tip then links.
- Keyboard and screen readers: the position in words (`percentileWords`) and `nearestPlaces`, three places just above
  and below with `PlacePreviewDirective` links. Ranked values only (`isRanked`), at least three places.

## What changed (UX wave 6, ADR-0080, area `placeChanges`)

`lx-place-changes` (`changes/`, pure picks in `changes/place-changes.ts`): a vertical timeline of the place's largest
moves between two consecutive published periods, after the neighbour bars. Inputs: `place`, `sections`.

- Candidates: the key values the category cards show (`keyMetrics`, this year as the page passes it), in page order.
  Every pair of neighbouring published values of a series is a possible move; left out and counted, in this order: the
  later value's flag marks a `seriesBreak`, either value has any other flag, the periods are not consecutive in the
  dataset's `temporalResolution` (`consecutivePeriods`, `shared/analytics/period-steps.ts`; 2023 → 2024, 2024-2025 → 2025-2026, Q4 → Q1, Dec → Jan; a snapshot never), the
  earlier value is 0 or below. One muted line says the counts ("Pairs of values not shown: 3 across a break …").
- The change: Explore's change map formula (`percentChange`, (b − a) / a × 100, `CHANGE_DECIMALS`), for every unit
  (rates too); the intro says once that it is computed from the two published values, which are shown with their
  periods and formatted as everywhere (`formatValue`).
- Picked: largest |% change|, at most 8, at most 2 per dataset, ties in page order (the newer pair of a row first).
  Each value's newest move ranks as if 1.25 times its size (`LATEST_BONUS`), so a recent move beats an older one of
  about the same size; the change shown is never altered. Shown newest first under year markers (the later period's
  year; within a year by the end of the period), ties in page order.
- An entry: the category icon on the line, the indicator name linking to its tab at the dataset (`?tab=<category>`,
  `#place-ds-<dataset>`), both values linking to Explore at their period (`exploreLink`; plain text where the level has
  no map), the change with an arrow and a word, and a compact `lx-source-chip`. Colour: with a better side
  (`hasBetterSide`) green better / red worse; without, green higher / ochre lower, never red (`lx-verdict-*`).
- Not shown when the key values have no pair of published values; with pairs but none shown, one line says so.
  Entries stagger in once (`lx-stagger`); none under reduced motion. e2e: `e2e/place-changes.spec.ts`.
