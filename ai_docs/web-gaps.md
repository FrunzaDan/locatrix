# Web: the Analytics "Gaps" tab

## What it is

Wave 20b (agent A1, plan question 6): how far apart the places of one level are on one ranked indicator, at every
period, and whether the places behind caught up. Ask and point (ADR-0048 amendment): numbers and chips only, never a
verdict sentence.

## Key files

`features/analytics/gaps/` (panel, `gaps-selection.service.ts` choices and loading, `gaps-catch-up.service.ts`,
`gaps-measures.ts`, `gaps-report.ts` notes and CSVs, `gaps-link-notices.ts`, `gaps-texts.ts`, `lorenz-chart.component.ts`,
wave 21 `gaps-templates.ts` and `gaps-gallery.component.ts`, wave 22 `gaps-weights.ts` and `gaps-weighting.service.ts`),
`shared/analytics/inequality.ts` (Gini, Lorenz, CV, fifths, `periodSpread`, `catchUp`, `ratioBasis`),
`features/analytics/gaps-url-state.ts`, `locale/gaps.ro.xlf`, `e2e/analytics-gaps.spec.ts`,
`e2e/analytics-gaps-examples.spec.ts`, `e2e/analytics-gaps-weighted.spec.ts`. The panel is `@defer`red: its own chunk (wave 21: 49.8 kB, 15.9 kB gzip).

## How it works

- URL: `?tab=gaps&gapind=<ds>/<ind>&gaplevel=&gapmeasure=gini|cv|ratio|gap|sd&gapperiod=` (Lorenz period)
  `&gapcatch=1&gapfrom=&gapchange=diff|pct&gapw=1`; each key resolves like the other tabs (`resolveChoice`, notice + fallback).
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
- Weight by population (wave 22, `gapw=1`, checkbox, default off; `gaps-weights.ts`): rates only (a total already
  grows with the population). Weights: the catalog's population `concept` (ADR-0057) at the level, **same year** as each
  period (`weightSources`: the one holding most years, then `populationsAt` order; a missing year takes the next). None
  → disabled, reason said (a `gapw=1` link gets a notice). Weighted: Gini, CV, mean, Lorenz (x = share of population);
  fifths, ratio, gap still count places. Column "Without population"; notes name each population and its periods,
  periods without one, places left out (counted once). Chip per population by the switch; credits, PNGs, CSV
  (`weighted_*`, `population_*`). Examples are unweighted: their links clear `gapw`; a weighted view is no example.
- Catching up (one click, `aria-expanded`): x = start value (`gapfrom`, default the earliest), y = change to the latest
  period, as the value views offer it (sum → % change; none → difference or %; modelled → difference). Chips: Spearman
  ρ, n, partial ρ with the links' `size` control (`links.json`, population density) at its period nearest at or before
  the start, with its n. Notes: regression to the mean, places left out (one end only, base ≤ 0), the control's period.
- Notes (screen, CSV, PNG footer): ecological fallacy, fifths by value at each period, `traitNotes`, modelled label,
  n changing across periods, coverage gaps, series breaks. CSVs: per period; catching up per place with the chips as
  summary lines; credits of every dataset used. PNGs of the three charts with footers.

- Examples (wave 21, ADR-0070): `Countries/<CC>/Content/gaps.json` (`gaps.schema.json`) → the optional `gaps` member of
  `content/<CC>.examples.<language>.json` (`GapsExample`: indicator, level, optional theme, measure, Lorenz period,
  `catchUp`, `from`, `change`, caveats; absent = none). The content step leaves out and reports (`content.invalid`) an
  unknown id or period, a sensitive or categorical indicator, a start at the latest period, `from`/`change` without
  `catchUp`. `ContentStore.gapsTemplates` → `availableGapsTemplates` (catalog, ranked, level offered, periods, measure
  and change the indicator allows) → `lx-gaps-gallery` (`<details>` open at first, cards drawn only while open; links
  `routerLink="."`, merge, `replaceUrl`, all seven keys, a left-out one cleared; `aria-current` on the view's).
  "What to look for" shows while `matchingGapsTemplate`: same indicator, level and catching up, and every key the
  example names. RO: six (GDP per inhabitant and own revenue catch-up, unemployment catch-up, GDP total spread; wave 24: firms per
  1,000 across municipalities, INS staff per 1,000 counties catching up from 2008).

## Gotchas

- `ro-population-density` is published per year since 2026-12-10 (1 MiB split): catching up loads its manifest and the
  years shown (plus `links.json`, 174 kB).
- Chrome keeps a closed `<details>`'s content rendered-but-skipped: a transition inside never ends (axe's wait hangs),
  so the gallery draws its cards only while open.
