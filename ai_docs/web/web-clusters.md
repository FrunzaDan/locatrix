# Web: the Analytics "Clusters" tab (ADR-0086)

Read when: you change the Clusters tab.
Last verified: 2026-12-31, 6e21b3c9 and the uncommitted work

## What it is

The tab is called "Clusters", in Romanian "Vecini". Are neighbouring places alike on one indicator? Global Moran's I, a Moran scatter, local clusters on a map, a list of
the indicators whose neighbours are most alike. Pipeline: [clusters](../pipeline/clusters.md). Ask and point: chips only.

## Key files

`features/analytics/clusters/` (panel, `clusters-selection.service.ts`, `clusters-model.ts`, `clusters-texts.ts`,
list, map), `shared/analytics/morans.ts`, `features/analytics/clusters-url-state.ts`, `testing/test-clusters.ts`, area
`clusters`.

## How it works

- URL: `tab=clusters&clind=<ds>/<ind>&cllevel=&clperiod=&clp=0.01` (absent `clp` = 0.05). Bad values → notices.
- Examples: `Content/clusters.json` (ADR-0145) in the shared gallery and note (`features/analytics/example-gallery/`); which open and which one the view is: `clusters-templates.ts`.
- The map draws the borders of the level above (`[overlay]`): several examples ask whether areas stop at them.
- Levels with boundaries and ≥ 30 places. Indicators: numeric, not categorical, band bounds hidden; sensitive included.
  Default: the first example that can open; without examples the file's top entry that is not sensitive (`rankedFirst`), the coarsest eligible level, the tested period.
- Global I computed in the browser from the file's neighbours; equals the C# step (`MORANS_FIXTURE`, 1e-9).
- Local Moran: 999 conditional permutations, mulberry32 seeded by FNV-1a of `<ds>/<ind>|<period>|<level>` (a link
  always shows the same map); folded pseudo p as PySAL. The note gives the count expected by chance (2·α·n).
- List "Most alike neighbours" from `clusters/<CC>/<level>.json`, search and category chips, each row a link.
- Scatter: standardised value vs neighbours' mean, slope I; quadrant key under the chart; PNG with footer.
- Colours (`clusters-model.ts`): direction → rating green/red, outliers the lighter step; no direction → greens high,
  `BELOW_YELLOWS` low; sensitive → `SEQUENTIAL_NEUTRAL`, no names on the scatter; not significant `ABOVE_SAME`; grey not
  counted; hatched coverage gaps.
- Table behind `<details>`, sorted by category then name (never value); CSV with method, statistic, notes, credits.
