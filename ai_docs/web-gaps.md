# Web: the Analytics "Gaps" tab

## What it is

Wave 20b (agent A1, plan question 6): how far apart the places of one level are on one ranked indicator, at every
period, and whether the places behind caught up. Ask and point (ADR-0048 amendment): numbers and chips only, never a
verdict sentence.

## Key files

`features/analytics/gaps/` (panel, `gaps-selection.service.ts` choices and loading, `gaps-catch-up.service.ts`,
`gaps-measures.ts`, `gaps-report.ts` notes and CSVs, `gaps-link-notices.ts`, `gaps-texts.ts`, `lorenz-chart.component.ts`),
`shared/analytics/inequality.ts` (Gini, Lorenz, CV, fifths, `periodSpread`, `catchUp`, `ratioBasis`),
`features/analytics/gaps-url-state.ts`, `locale/gaps.ro.xlf`, `e2e/analytics-gaps.spec.ts`. The panel is `@defer`red:
its own chunk (49 kB, ~13 kB compressed).

## How it works

- URL: `?tab=gaps&gapind=<ds>/<ind>&gaplevel=&gapmeasure=gini|cv|ratio|gap|sd&gapperiod=` (Lorenz period)
  `&gapcatch=1&gapfrom=&gapchange=diff|pct`; each key resolves like the other tabs (`resolveChoice`, notice + fallback).
- Indicators: `isRanked` only (sensitive and categorical never offered; the picker says so); default the first featured
  one that is not a population. Levels: catalog levels with ≥ 5 places the dataset publishes; default the coarse map level.
- Every period of the indicator at the level is loaded (`yearsRequest` of all periods); coverage gaps left out and counted.
- Per period (unweighted, each place once): n, mean, SD, CV, Gini, bottom and top fifth (⌊n/5⌋ places each, by value
  at that period, ties by id; mean and median), top ÷ bottom, top − bottom. Fewer than 5 places: no measures (noted).
- Ratio basis (`ratioBasis`): `total` (aggregation sum or a concept) or `rate` (aggregation none, unit "per …", "%",
  "percent"). Without one (°C, years, scores, km): no Gini, Lorenz, CV or ratio; SD and the gap instead, the reason
  said. A period with a negative value: no Gini/CV/ratio there (noted).
- Line chart of the measure picked over time; table of every period; Lorenz curve of a picked period (own chart,
  dashed diagonal "every place equal").
- Catching up (one click, `aria-expanded`): x = start value (`gapfrom`, default the earliest), y = change to the latest
  period, as the value views offer it (sum → % change; none → difference or %; modelled → difference). Chips: Spearman
  ρ, n, partial ρ with the links' `size` control (`links.json`, population density) at its period nearest at or before
  the start, with its n. Notes: regression to the mean, places left out (one end only, base ≤ 0), the control's period.
- Notes (screen, CSV, PNG footer): ecological fallacy, fifths by value at each period, `traitNotes`, modelled label,
  n changing across periods, coverage gaps, series breaks. CSVs: per period; catching up per place with the chips as
  summary lines; credits of every dataset used. PNGs of the three charts with footers.

## Gotchas

- `ro-population-density` is one 2.5 MB file: catching up at any level loads it (plus `links.json`, 174 kB).
- No content kind for Gaps examples yet (`content-examples.schema.json`).
