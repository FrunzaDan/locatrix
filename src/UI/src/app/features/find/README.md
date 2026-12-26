# Find places (`/find`)

Pick a level, add up to five conditions on published values joined with "and", and see the places that meet them all.
A search can also be made around a place ("close to where I work"). Messages: areas `placeFinder` and `findNear`.

## The address

`/find?level=<level>&c=<dataset>.<indicator>:<op>[:<number>],…`, built by `findLink(query)`. Ops: `gt`, `lt`,
`gt-country`, `lt-country`, `gt-parent`, `lt-parent`, `top-tenth`, `bottom-tenth`. A part that cannot be used is
dropped and named in `lx-link-notice`, never an error.

`&near=<place id>:<km>` (5 to 100 km) keeps the places close to one place of the finest level. It is not one of the five
conditions. An address without it searches the whole country, as it always did.

## Around a place (`near/`)

- Distance: a straight line between two centres. The centre of a locality is where its people live: the inhabited square
  kilometre with the shortest average distance to all its residents (ADR-0105, `geo/<CC>/centres.json`). A county's is the
  middle of its area. An older bundle without the file uses the middle of the box around the boundary. One function gives
  it, `levelCentres` (`shared/map/place-centres.ts`), also to God's Eye's "nearest"; `nearHow` words the rule used, on the
  page and in the CSV. `near-search.ts` loads the file (32 KB compressed) only when a place is searched around.
- Offered at a level with 20 places or more (not regions). At county level the centre is still a locality.
- The place at the centre is not a result. The list starts with the nearest; the map shows only the area the circle
  reaches.

## Layout

A table of three or more conditions stands under the map, at the card's whole width; beside it, it scrolled sideways at
1280 px. Up to 960 px the count is repeated above the conditions, with a link to the results.

## To the Compare page

Up to three rows can be ticked and opened with "Compare these places" (`results/`), where the Compare page takes the level
(place files, not the country). A fourth box is `aria-disabled`, not `disabled`, so the keyboard reaches it and hears why. A
tick goes when its place leaves the results; ticks are not in the address. `COMPARED_AT_MOST` follows Compare's `MAX_PLACES`.
The boxes stand inside the row's heading: a column of their own would make a table of five conditions scroll sideways.

## Ready-made questions

The country's view `find-questions` (`Countries/<CC>/Content/views/find-questions.json`, ADR-0104): the figures with one
`group` are one question's conditions (`refs[0]`, `op`, `number`); the view's text `<group>` is its title and
`<group>-note` its note, shown again over the results. A question with a condition the page cannot use is left out whole.
Shown at the finest level only; other levels, and a country without the file, get searches built from the featured
indicators. Both come from `find-examples.ts`.

## Rules

- Indicators: published at the level, ranked (no sensitive or categorical, ADR-0048), observed (ADR-0041).
  `mayCombine` guards each picker and the address, so no identity × justice pair can be built.
- "Best"/"worst" tenth only with a cited direction, otherwise "highest"/"lowest". Coverage gaps (ADR-0027) are left out
  and counted.
- A 0 is a value: it fails "above 0". A missing value leaves a place unknown: grey on the map, counted and listed under the
  results ("Not known for…"), and counted in the CSV's notes.

Pure and tested: `find-query.ts`, `find-conditions.ts`, `find-words.ts`, `find-examples.ts`, `near/find-near.ts`. e2e: `e2e/find.spec.ts`.
