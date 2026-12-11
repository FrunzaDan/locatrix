# Compare page (`/compare?places=<id>,<id>,<id>`)

Up to three places of one level side by side: every published value each has, by top-level category and dataset,
from the place files (ADR-0037). Messages: area `comparePage`. Notes: `ai_docs/web-compare.md`.

## Parts

- `compare-places.ts`: reads `?places=` (`readPlaces`): known places (a former id opens the current one), each once,
  of the first one's level, at most `MAX_PLACES` (3); the country and levels without place files are refused. Every
  id left out gets an `lx-link-notice` sentence and the address is rewritten in place (`replaceUrl`).
- `compare-rows.ts`: the tables (`compareCategories`, `compareRow`), filter by name, "only values every place has".
- `compare-picker/`: "Add a place", the global search's ranking over the chosen level (or every comparable level
  while nothing is chosen); each result is a button.
- `compare-page.component.*`: place cards (letter A/B/C, level, parent, remove), tools, one card per category
  (the first open; every one while a filter is typed), a table per dataset with its source chip.

## Rules

- Nothing computed from values: values and ranks are shown as published, never subtracted.
- "Best of these" (letter column tinted, icon and words, never colour alone) only when the row's values share the
  latest period, are ranked (not sensitive or categorical, ADR-0048), none is a coverage gap, the indicator cites a
  better side, and the ranks are not all tied. Otherwise the row says why ("periods", "gap", "unranked") or, without
  a better side, shows the ranks (1 = highest) and marks nobody.
- The category line "Best rank in N rows: A x · B y" counts only those rows.
- Each row links to Analytics → Compare for the indicator over time with the same places.
- Links in: the nav ("Compare", `g c`), the place page's side-by-side tab ("Add a third place").
