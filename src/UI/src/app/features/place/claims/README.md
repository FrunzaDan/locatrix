# Check a claim (`/claims?place=<id>&claim=<id>`, view `claims`, ADR-0104)

"Our population halved", "the school results are the worst": the reader picks what was said and sees the published figures
that speak to it, with years, source, what is counted and what the figures do not say. A page of its own, so the place page
asks for nothing more; in the sidebar and the search, and linked from "Told in plain words" on the Overview.

- `claims.ts`: the list of claims and every calculation. `claim-answer.ts`: one claim's answer. `claim-texts.ts`: sentences.
- `claims-page.component.*`: place, list. `claim-answer.component.*`: the open answer, the rank's data, the copied line.
- Content: `Countries/<CC>/Content/views/claims.json`. No claim, dataset or country name is in the code.

Before a place is chosen: the reader's pinned places as links; without any, the first three claims worded the same for every
level (`claimExamples`), as examples of what can be checked.

## Content file

- One figure per claim: `op` says how it is read (`CLAIM_OPS`), `number` how many years back. Several `refs` are added up.
- Figures with `group` = the claim's id are read with it, in order. `more` takes four: older and children, then the same two
  of a second source, which use the first pair's labels; `where` names each source.
- Texts of a claim: `claim` (or `claim-<level>`; a level with neither does not get the claim), `cannot`, `by` (the office
  named in the copied line; the view's own `by` otherwise).
  `negative`: said when the nearest figure of an unanswered claim is below zero.
- Texts of the view: `<dataset id>`, `<dataset id>-<level>` or `<dataset id>-<place id>` (a place with several budgets) = what it counts; `among-<level>` = what ranks compare with.
- A claim is listed at a level only when its dataset has the level. `content/<CC>.json` is read on every page: keep it short.

## Rules

- **A lead** ("By this figure, it is so", "Not by this figure", "The figures do not say the same") only for an exact claim,
  always in the text colour. None when the place was split or many people registered at once (the rules of "Your generation
  here"), when a compared count is below 20, for a small group (ADR-0103), and for moves, doctors and money.
- The first year is the place's first comparable one: 1992, later for newer communes or after a split.
- "Growing" and "fewer births" need two comparisons to agree (first year and ten years ago; one year and three together).
- Two sources that differ stand together: the register and the 2021 census.
- **Ranks** are among the places with the same parent, in the year of the place's own latest value, without small groups; how
  many are left out is said. One year of one dataset is read, only when such a claim is opened. Only `lowest-named` (fewest
  people, a neutral fact) names the first place; "worst" and "oldest" give the range of values.
- 0 is shown beside the year before; no value says that the source lists none.
- `domicile_departures` already includes emigrants: never add them. A county's moves include those between its localities.
- What no figure answers (income, people abroad, crime in one locality, waste) is listed with the reason and the nearest one.
- The copied line carries the warnings too, and for a claim nobody can answer the reason comes before the nearest figure.
- A link to an answer carries `#claim-<id>`, so the page opens at it.
