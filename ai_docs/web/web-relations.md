# Web: Relations tab (any indicator against every other)

Read when: you change the Relations tab.
Last verified: 2026-12-31, 6e21b3c9 and the uncommitted work

## What it is

The Analytics tab `tab=relations` (ADR-0090): one indicator of a level against every other one ("What goes with…"),
or a main indicator against up to six at once ("Several at once…", `explain` in the code), computed in the browser from `relations/<CC>/<level>.json`
(pipeline: [relations](../pipeline/relations.md)). Every row is weighed by the evidence ladder (ADR-0091).

## Key files / paths (`src/UI/src/app/features/analytics/`)

- `relations-url-state.ts`: keys `rmode=with|explain`, `rlevel`, `rind`, `rcat`, `rgrade`, `rsort=grade`, `ry`,
  `rx` (≤ 6, comma-separated), `rwithin=1`, `rctl=1`; defaults stay out of the URL.
  `rgrade` takes the four grades a listed row can have (`FILTER_GRADES`); any other gets a notice.
- `relations/relations-panel.component.*`: level (boundary levels with ≥ 30 places, default the finest), the file,
  URL resolution and notices (unknown ids, forbidden pairs, more than six X's).
- `relations/relations-data.ts`, `relations-ranks.ts`: the pair maths (pure). `relations/explain-model.ts`: Explain's least squares (pure).
- `relations/slices.ts`: `Steps`, `runInSlices` (≈ 12 ms a slice, on timers), for every calculation of the tab over a few ms.
- `relations/relations-rows.ts`: what a row shows (`RowView`) and `weighSteps`.
- `relations/relations-with.component.*`, `relations/relations-explain.component.*`: the two modes, CSV, PNG.
- `relations/relations-texts.ts`: control, definition and verdict labels; the notes. Grade names come from
  `evidence-texts.ts`. i18n area `relations`.
- Fixture: `testing/test-relations.ts` (`testRelations`, `relationsCatalog`, `RelationsData`).

## How it works

- Examples: `Content/relations.json` (ADR-0145) in the shared gallery and note (`features/analytics/example-gallery/`); which open and which one the view is: `relations-templates.ts`.
- `rankValues` (`relations-ranks.ts`) sorts each indicator once; the ranks of any subset of places come from counting places per
  distinct value (`ranksAt`, ties share their mean rank) and are reused when the places are all of a side's own. Spearman ρ on the
  places with both values (n ≥ 30), Pearson r on values, a rank partial ρ per control on the places with all three.
- A control does not apply when a side is of its dataset or of its family: `isMeasuredByControl`
  (`shared/analytics/evidence-relations.ts`), the one rule of this tab and the 2D ladder. A shared input is not enough.
- Pairs true by definition (same dataset, same family, a shared input) go to a folded group ("Linked by how they are made"), never ranked; one dataset has its own grade (ADR-0128). Justice × civic or identity is never computed (`relationForbidden` → `isForbiddenPair`).
- Near-copies: in |ρ| order, a row with |ρ| ≥ 0.95 to a row listed above folds under it ("+3 near-copies"); when a
  filter hides the row above, its matching near-copies are listed as rows. A bound
  on ρ with the picked indicator and a 256-place screen of rank r (≥ 0.8) skip most exact checks; each pair is checked once per level (`PreparedRelations.copies`).
- Nothing holds the page: sorting the level (`prepareSteps`), the scan (`scanSteps`) and the evidence run in slices, stopped by
  a new choice, another level or leaving. The first slice of the first two runs at once: a level done in it (few places)
  never flashes a loading state. Until the level is sorted the panel's `set` is null and nothing is written to the
  address; until the scan is done `scan` is null: the loading state, never the old list under the new name. The category
  chips stay meanwhile.
- Evidence: `weighEvidence` per row, those on screen first (`scanned` = pairs computed), without the
  shared-denominator shuffles; opening a row ("Checks") weighs it in full. The page gets the grades every 150 ms and at the
  end. Grade filter and sort follow them; without either, new grades change only the badges (`evidenceOf`), never `rows()`.
- `weighEvidence` sorts each side once; a check over part of the places derives its ranks from that order (`ranksOfPart`): 1-2 ms a row
  for municipalities (M2), about 20 ms with the shuffles.
- Several at once is computed in one go: under 10 ms with six indicators and the controls (M2, municipalities).
- Opening a row replaces its badge with the full grade; filter, sort and CSV keep the scan's, so an opened row never moves.
- Pairs where one side never varies are counted apart from pairs with too few places.
- Controls verdict chips, their CSV columns and the ladder use one rule and one wording (`evidenceControlVerdict`,
  `controlVerdictWord`), so a chip cannot contradict the row's checks. A row opens 2D (X = picked, Y = row, level) or
  3D with Z = the control that moves ρ most.
- Explain: percentile ranks (`(rank − 0.5) / n`) over the places with every value; `rwithin=1` demeans them within
  parents (off, with the reason, where the level's file has no parents). R² of the set, R² after each X in the order
  chosen (after the controls with `rctl=1`), each X's drop in R²
  when removed, partial ρ² = drop ÷ (1 − R² without it) with the sign of its coefficient. An X the earlier ones
  explain (R² > 0.9999) or that does not vary → a notice, not NaN. Wording: "keeps a link with Y when the others are
  held equal" (|partial| ≥ 0.1), "keeps a link of the other sign", "loses it"; never a cause.
- Under 0.1 both alone and with the others held equal, the verdict is "no link with Y".
- Notes on screen, in the CSV (`#` rows) and the PNG footer: places not people, ρ on ranks, chance hits, computed by
  the app; trait notes of sensitive or money indicators; credits of every dataset used (`download-credits.ts`).
- PNG: `lx-image-export` reads the card's heading and tables (the actions column has a hidden header, so it is left out).

## Gotchas

- `weighEvidence` is called through a typed alias with `{ skip: ['denominator'] }`.
- Specs: the list comes on timers; wait for it (`until`). `slowClock()` gives each slice one step, to look at what shows meanwhile.
