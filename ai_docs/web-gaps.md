# Web: the Analytics "Gaps" tab

## What it is

How far apart the places of one level are on one ranked indicator at every period, and whether the places behind
caught up. Ask and point (ADR-0048 amendment): numbers and chips only, never a verdict sentence.

## Key files

`features/analytics/gaps/` (`@defer`red chunk), `shared/analytics/inequality.ts` (Gini, Lorenz, CV, fifths,
`catchUp`, `ratioBasis`), `features/analytics/gaps-url-state.ts`, `e2e/analytics-gaps*.spec.ts`.

## How it works

- URL: `tab=gaps&gapind=&gaplevel=&gapmeasure=gini|cv|ratio|gap|sd&gapperiod=&gapcatch=1&gapfrom=&gapchange=diff|pct&gapw=1`.
- Indicators: `isRanked` only. Levels with ≥ 5 places. Every period loaded; coverage gaps left out and counted.
- Per period: n, mean, SD, CV, Gini, bottom and top fifth, top ÷ bottom, top − bottom. Gini/CV/ratio need a ratio
  basis (`total` or `rate`); otherwise SD and the gap, with the reason said; not where a value is negative.
- Weight by population (`gapw=1`, rates only, ADR-0070): the catalog's population `concept` of the same year;
  weighted Gini, CV, mean, Lorenz; fifths still count places. No population → disabled with a reason.
- Catching up: x = start value, y = change to the latest period (as value views offer it); chips Spearman ρ, n,
  partial ρ with the links' `size` control. Notes: regression to the mean, places left out.
- Examples (ADR-0070; 21 since the analytics wave): `Countries/<CC>/Content/gaps.json` → optional `gaps` in the examples file; the content step
  drops bad ones (`content.invalid`). Examples are unweighted.
- Notes, CSVs and PNG footers carry trait notes, series breaks, coverage gaps and credits.

## Gotchas

- Chrome keeps a closed `<details>`'s content rendered-but-skipped: a transition inside never ends (axe hangs), so
  the gallery draws its cards only while open.
