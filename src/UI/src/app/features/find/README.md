# Find places (`/find`, ADR-0080 idea 6)

Pick a level, add up to five conditions on published values joined with "and", and see the places that meet them all
(count, map, sortable table, CSV). Messages: area `placeFinder`. Owner question Q5 (assumed): one level, "and" only,
up to 5 conditions, the latest period of each.

## The address

`/find?level=<level>&c=<dataset>.<indicator>:<op>[:<number>],…` — one `c` parameter (catalog ids hold no `.`, `:` or
`,`), built by `findLink(query)`. Ops: `gt`, `lt` (with a number), `gt-country`, `lt-country`, `gt-parent`,
`lt-parent`, `top-tenth`, `bottom-tenth`. Every change is written back (`replaceUrl`). A part that cannot be used
(unknown level or indicator, not offered at the level, unknown or impossible test, missing number, forbidden pair,
more than five) is dropped and named in `lx-link-notice`, never an error.

## Rules

- Levels: catalog boundary levels with at least one offered indicator; default the finest (no level id in code).
- Indicators: published at the level, ranked (`isRanked`: no sensitive or categorical, ADR-0048), observed (ADR-0041),
  not a band bound. `mayCombine` guards each picker and the address, so no identity × justice pair can be built.
- Country test only where the dataset publishes the country's level; parent test only where it publishes the parents'.
  "Best"/"worst" tenth only with a cited direction, otherwise "highest"/"lowest".
- Data: each indicator's latest period at the level from the outline, then only that year's file
  (`ObservationStore.request`; e.g. 0.75 MB of a 25.5 MB dataset).
- Tenths: the ⌈n/10⌉ highest (or lowest) values, ties at the cut included (`tenthCutoff`). Coverage gaps (ADR-0027)
  are left out and counted.
- A place fails on one failed condition; otherwise a missing value leaves it unknown (grey). With no match, the
  condition met by the fewest places is named, with how many would match without it.
- Map: `lx-small-map`; a tiled level is a heavy GeoJSON and loads only after "Show map" (size from a HEAD request).

Pure and tested: `find-query.ts`, `find-conditions.ts`, `find-words.ts`, `find-examples.ts`, `map/find-map.ts`,
`results/find-table.ts`. e2e: `e2e/find.spec.ts`.
