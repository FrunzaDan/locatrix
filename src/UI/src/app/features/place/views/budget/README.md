# Place page: "Where the local budget goes"

View `budget` (ADR-0104): of every hundred the local budget spends, how many go where. Content:
`Countries/<CC>/Content/views/budget.json`. `budget.ts` holds the calculations; `topBudgetParts` is for other pages.

## What the content holds

- First figure: the published total; `from` = the first year whose parts can be used.
- `group: "part"`: a named part, with `refs` added up and `label` (without one it stays in the rest); text `about`: examples.
- `group: "population"`: registered people a year, for the amount per person.
- `group: "size"`: the sizes places are compared in, `from` and `to` inclusive; used only at a level whose place files
  have a population band.
- Texts: `who-pays`; `about-<level>` (what a sum of places leaves out; not shown for a place with one child); `budgets-<place id>` (which budgets a
  place with several of them adds up; also on the printed summary);
  `compare-<level>` (the button) and `others-<level>`. A level without `compare-` has no comparison.

## Rules

- The latest three years from `from` on, added up. A year counts only with the total and every part; the page names a
  year left out and why (total withheld, ADR-0102, or an amount missing).
- "Everything else" = published total − the parts shown: at most nine, each at least 0.5 of a hundred.
- An amount below zero (money of earlier years recovered) can make the parts more than the total: no split then.
- Comparison: the money of the other places added together, in the latest year only, on both sides. Three years would
  load about 430 kB gzipped; one is about 170 kB, plus 19 kB of population. Nothing loads before the button is pressed.
- One bar colour: a larger share is neither better nor worse.

Source of "the health insurance fund pays most public health care": INS, System of Health Accounts 2023 (press release
`scs2023e.pdf`, checked 2026-12-22): compulsory insurance 61.9 % of current health spending, government schemes 14.3 %.
