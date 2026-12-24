# The printed summary of a place (view `one-page`, ADR-0104)

What the Overview prints, and what the header's button "Print a summary" prints from any tab: sentences, then the numbers
behind them, on one A4 page for most places and at most two. Other tabs print themselves.

- `one-page.ts`: the numbers, from the place's own file: published values, sums, differences and shares of them.
- `sheet-sentences.ts`: the sentences, each a pure function that returns null when it cannot be said.
- `place-words.ts`: the base of both views: the numbers, and `said`, each sentence with its note and the datasets and years it used.
- `place-in-short.component`: "In short" on the Overview, the same sentences on screen with their notes, their sources and links to
  what each sums up (`Said.of`): a figure's row (ADR-0118) or a written view, named after it. Not on paper.
- `place-sheet.component`: the page. `place-print.component`: chooses the summary or the open tab, adds date and address.
- `sheet-print.service.ts`: the button. `beforeprint` builds the page in the same moment, `afterprint` removes it. It asks
  for nothing: what the page has not loaded (twins) is not on it. Its code is part of the place page's chunk, because
  the browser takes its picture right after `beforeprint` and does not wait for a download.

## Content (`Countries/<CC>/Content/views/one-page.json`)

- Figures by `group`: `people` (registered people a year), `births`, `deaths`, `exam` (a share whose catalog entry names
  its two counts; texts `did` and `did-one` finish the sentence), `more` (shown as published).
- Texts: `registered`, `exams` (notes under the tables). The view `budget` has `budgets-<place id>` for a place whose figures
  hold several local budgets: it says which, and the budget's sentence and heading turn plural.
- The ages come from the view `generations`, the budget from `budget`, "What is here" from `what-is-here` (finest level only).

## Rules of the sentences

- What is, beside the place's own first year or the country. No cause, no verdict, no forecast, no "since".
- "Here", never the name: in Romanian a name would need its article and its gender. The heading has the name.
- Within 3 %: "about as many". From double up: "x times as many". Any count below 20: no sentence.
- A flagged, missing or old value (more than a year behind its dataset) is not said. An exam with fewer than 20 candidates is said
  as three years together, from 20 up, without the country beside it.
- The years before a fall that may mean a smaller area are left out, and the sentence says so; so do a late first year and a
  sudden rise. The rules and the words are those of `views/generations`.
- The largest parts of the budget: three in the sentence, six in the table, over the budget view's own years.
- Births and deaths are rows in "More figures" only when they cannot be a sentence.

## Paper

- Marks are SVG: browsers leave out background colours when they print. Black and white is enough to read it.
- A source is listed once with the years used, unless its attribution names a range itself; its licence is added when the
  attribution does not word it already.
- `e2e/place-sheet.spec.ts` checks the page count, the requests and the button; a longer text can cost a second sheet.
