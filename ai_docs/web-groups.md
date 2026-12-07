# Web: the Analytics "Groups" tab

## What it is

Wave 19 (agent G): one indicator at one level and period, its places split into groups, every place a dot in its
group's row with the group's box (Q1–Q3) and median. Asks "do groups differ?" without saying they do (ask and point,
ADR-0048 amendment of 2026-12-06): only computed numbers, position words and chips.

## Key files

`features/analytics/groups/` (panel, `groups-texts.ts` words), `shared/charts/strip-chart/` (`stripOptions`),
`shared/analytics/groups.ts` (quantiles, size bands, folding, box overlap, within-band medians, jitter), `features/analytics/groups-url-state.ts`,
`features/analytics/groups/groups-templates.ts`, examples in `Countries/RO/Content/groups.json` → `content/<CC>.examples.json`
(`ContentStore.groupsTemplates`, ADR-0063),
`locale/groups.ro.xlf`, `e2e/analytics-groups.spec.ts`.

## How it works

- URL: `?tab=groups&gind=<ds>/<ind>&gperiod=&glevel=&gby=region|size|urban|<ds>/<ind>&gbyperiod=&gvalues=capita&gwithin=1`.
  Each key resolves like the correlation tabs (`resolveChoice`, notice + fallback; an echo of the panel's own last
  choice is not reported). `gbyperiod` only for a categorical grouping (default: its latest period in or before the
  value's year, so the mayor in office then).
- Indicators: axis candidates (`isAxisCandidate`); default the first featured one that is not a population.
  Levels: catalog levels with ≥ 3 places the dataset publishes; default the maps' coarse level.
- Groupings offered at the level: `region` when the places have parents below the country (`parentLevelOf`,
  `ancestorAt`); `size` when the level has a population (`populationIndicator`, ADR-0057); `urban` when the level's
  entities carry both `urban` values; every categorical indicator at the level that `isForbiddenPair` allows with the
  indicator (justice × civic/identity never offered).
- Values: published (coverage gaps left out and counted), or per inhabitant through `value-view-per-capita.ts`
  (`perCapitaOption`/`Needs`/`Values`: totals only, its notes, scale and "(computed)" label).
- Size bands: equal-count fifths by population (`sizeBands`, ties by id), population at the value's year, else the
  latest earlier, else the earliest (noted). Places without one are left out and counted.
- Groups: only categories are folded ("Other", < 5 places, counted); groups ordered by n, size bands by population,
  never by value (no ranking of sensitive data). Box vs the largest group's: `boxOverlap` → "Boxes overlap" /
  "apart: this one higher|lower"; chip "k of m" overlapping.
- `gwithin=1`: medians per group inside each size fifth of the grouped places (`withinBandMedians`), n in brackets;
  off for `gby=size` or without a population.
- Colours: a category's own catalog colour, else `categoryScale`'s beside-own slots, "Other" `CATEGORY_OTHER`; other
  groupings slots 0–4 (never red/green) when ≤ 5 groups, else one colour (rows carry the labels).
- Notes (screen and CSV): ecological fallacy, no effect, order, `traitNotes` of both indicators, per-capita notes,
  gaps, ungrouped, folded, size-band population. CSV: one row per place (group, value, inputs, population, band), group
  and within lines, credits of every dataset used. Sources: chips under both pickers, `lx-source-attribution`.

## Gotchas

- ECharts setup has only line and scatter series: boxes are line series (`stripOptions`); no `echarts-setup.ts` change.
- The "Every place" table renders only once opened (thousands of rows at LAU).
- PNG (wave 20b A3): `lx-image-export` on the strip chart; the footer carries the title, notes, every source's attribution
  and the disclaimer.
