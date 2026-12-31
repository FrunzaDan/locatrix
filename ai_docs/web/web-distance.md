# Web: the Analytics "Distance" tab

Read when: you change the Distance tab or the dataset `ro-large-city-distance`.
Last verified: 2026-12-31, 6e21b3c9 and the uncommitted work

## What it is

One ranked indicator by the distance of each place from the nearest large city (ADR-0146): the middle place of each band
at one or two periods, or the middle % change between them. Ask and point: never where "it stops".

## Key files

`features/analytics/distance/`, `features/analytics/distance-url-state.ts`, `shared/analytics/distance-bands.ts` (bands,
who is in them, medians, changes), fixture `testing/test-distance.ts`, `e2e/analytics-distance.spec.ts`. Words: `Countries/RO/Content/distances.json` and the view `large-cities`.
Data: `Products/CityDistances/`; the pack's `LargeCities` gives the threshold (RO: 150,000 residents), the build finds the cities.

## How it works

- URL: `tab=distance&diind=&diperiod=&difrom=&dishow=change&dicity=<code>&ditowns=1`. No level key: the finest level the distances
  are published at. A bare link opens on the first example (`distances` of the examples file).
- The tab exists only where the country has the written view `large-cities` and its figure `distance` names two indicators in
  the catalog: the km, then the category of the nearest city (`distance-offer.ts`). So `ANALYTICS_TABS` is not the list on
  screen: use the page's `tabs()`. Until content and catalog are read, only a link to the tab shows it.
- Texts of the view: `title`, `what` + `rule` (introduction), `medium` (right under the chart: the last band holds the places around
  medium cities), `places` (first note). A missing one is left out. The examples name the controls ("Show the towns too", "Pick one city"): change both together.
- Bands are declared once, `DISTANCE_BANDS`. A place whose nearest city is known and whose distance is 0 or absent is a large city: in no band. Towns
  (`urban`) are left out and counted unless `ditowns=1`.
- Under 5 places with a value (`MIN_BAND_PLACES`): no point, a gap in the line, "fewer than 5 places" in the table, a note.
- Change: base above 0, no coverage gap, never across a series break (`placeChanges`); all broken → the reason instead of the chart. Two
  periods on both sides of a break are drawn, with a note. The years between are read only for series with breaks.
- Lines are ink, solid and dashed: `colour-standard.spec.ts` allows no naming colour here. The map's bands go yellow (near) to dark
  green (far): low to high, not better.
- CSV: one row per band, not per place.

## Gotchas

- Neither `questionsFor` nor `lx-analytics-links` leads here yet; the picker's rule is `inDistance` in `analytics-questions.ts`.
- `dicity` is the city's rank by residents: another census can renumber it, and saved links with it.
- Distances are published with one decimal, so 9 communes just under a limit (24.996 km) are in the next band: 48, 56, 81, 88, 104, 229,
  597, 1,659 communes. One city alone has thin bands: 8 of the 11 have one under 5 communes.
- Links found does not test the distance (`LinkPairRules.NotTested`); clusters and stand-outs leave it out
  (`ICountryPack.PositionIndicators`): neighbours are alike in it by construction.
