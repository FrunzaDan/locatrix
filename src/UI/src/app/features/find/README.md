# Find places (`/find`)

Pick a level, add up to five conditions on published values joined with "and", and see the places that meet them all.
Messages: area `placeFinder`.

## The address

`/find?level=<level>&c=<dataset>.<indicator>:<op>[:<number>],…`, built by `findLink(query)`. Ops: `gt`, `lt`,
`gt-country`, `lt-country`, `gt-parent`, `lt-parent`, `top-tenth`, `bottom-tenth`. A part that cannot be used is
dropped and named in `lx-link-notice`, never an error.

## Rules

- Indicators: published at the level, ranked (no sensitive or categorical, ADR-0048), observed (ADR-0041).
  `mayCombine` guards each picker and the address, so no identity × justice pair can be built.
- "Best"/"worst" tenth only with a cited direction, otherwise "highest"/"lowest". Coverage gaps (ADR-0027) are left out
  and counted.
- A missing value leaves a place unknown (grey).

Pure and tested: `find-query.ts`, `find-conditions.ts`, `find-words.ts`. e2e: `e2e/find.spec.ts`.
