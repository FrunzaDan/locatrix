# Find places (`/find`)

UX wave 7, idea 6 (ADR-0080): pick a level, add up to five conditions on published values, joined with "and", and see
the places that meet them all as a count, a map and a sortable table with a CSV. Messages: area `placeFinder`
(`src/locale/placeFinder.ro.xlf`). Owner question Q5 (assumed): one level, "and" only, up to 5 conditions, the latest
period of each.

## The address

`/find?level=<level id>&c=<dataset>.<indicator>:<op>[:<number>],<dataset>.<indicator>:<op>…`: one `c` parameter, the
conditions joined with commas (catalog ids hold no `.`, `:` or `,`), so a search is one `findLink(query)`. Tests (`op`):
`gt`, `lt` (with a number), `gt-country`, `lt-country`, `gt-parent`, `lt-parent`, `top-tenth`, `bottom-tenth`. Every
change is written there (`replaceUrl`) and read back, so a shared link reopens the same search. A part that cannot be
used (unknown level or indicator, an indicator not offered at the level, an unknown test or one the dataset cannot make,
a missing number, a forbidden pair, more than five) is left out and named in `lx-link-notice`, never an error.

## What is offered

- Levels: the catalog's boundary levels where at least one indicator is offered; default the finest (no level id in the
  code). The parents' level is read from the places (`parentId`), the country's level from the country entity.
- Indicators (the picker Explore uses, grouped by the category tree, searchable): published at the level, ranked
  (`isRanked`: no sensitive or categorical ones, ADR-0048), observed (no projection, ADR-0041), not a band bound. So
  no census identity × justice pair can be built; `mayCombine` guards each picker and the address anyway.
- Tests: the country's value only where the dataset publishes the country's level, the parent's only where it publishes
  the parents' level. "Best" or "worst" tenth only with a cited direction; otherwise highest and lowest.

## How it tests

- Each indicator once, its latest period at the level from the outline, then only that year's file
  (`ObservationStore.request`, ADR-0009 split; no new artifact): e.g. a municipal share of 0–14-year-olds loads
  `years/2026.json` (0.75 MB of the dataset's 25.5 MB).
- Coverage gaps (ADR-0027) are left out and counted under the condition. The highest tenth is the ⌈n/10⌉ highest
  values, ties at the cut included (`tenthCutoff`); the lowest likewise.
- A place meets the search when it meets every condition; one failure makes it fail; otherwise a missing value (or an
  unpublished country or parent value) leaves it unknown (grey on the map). With no match, the condition met by the
  fewest places is named, with how many would meet the others without it.

## Parts

- `find-page.component.*` (`lx-find-page`): the level, the conditions, the notices, the results; writes the address.
- `find-catalog.service.ts` (`FindCatalog`, page-provided): levels, offered indicators and tests, picker groups, loading.
- `condition/` (`lx-find-condition`): indicator, test, number with its unit, remove; under them the latest period, what
  the value is tested against (the country's value, the parents', a tenth's cut-off), coverage gaps, the source chip.
- `results/` (`lx-find-results`): place (link with `lxPlacePreview`), parent, each condition's value with its unit and
  flag (and the parent's value for a parent test); sort buttons in the headings (`aria-sort`), 50 rows then "Show more";
  CSV (`downloadCsv`) with the search in words and the datasets' credits as `#` notes. `find-table.ts`: columns, CSV.
- `map/` (`lx-find-map`): `lx-small-map` (SVG, no MapLibre): matches filled (categorical slot 1), the rest the blue
  ramp's lightest step, unknown grey; a level the catalog tiles is a heavy GeoJSON and loads only after "Show map"
  (its size from a HEAD request); the boundaries' source chip.
- Pure and tested: `find-query.ts` (parse, write), `find-conditions.ts` (tests, tenths, result, sort),
  `find-words.ts`, `find-examples.ts` (three example searches from `CatalogStore.featured()`), `map/find-map.ts`,
  `results/find-table.ts`. e2e: `e2e/find.spec.ts`.

Motion: the results fade in (`lx-enter-fade`), nothing under reduced motion. Phones: the condition's fields stack and the
map goes above the table.
