# Web: the Analytics "Groups" tab

Read when: you change the Groups tab.
Last verified: 2026-12-31, 6e21b3c9 and the uncommitted work

## What it is

One indicator at one level and period, places split into groups, every place a dot in its group's row with the
group's box (Q1–Q3) and median. Asks "do groups differ?" without saying they do (ask and point, ADR-0048 amendment).

## Key files

`features/analytics/groups/`, `features/analytics/groups-url-state.ts`, `shared/charts/strip-chart/`,
`shared/analytics/groups.ts`, examples `Countries/RO/Content/groups.json`, `e2e/analytics-groups.spec.ts`.

## How it works

- URL: `tab=groups&gind=<ds>/<ind>&gperiod=&glevel=&gby=region|size|urban|<ds>/<ind>&gbyperiod=&gvalues=capita&gwithin=1&gmatch=1`.
  Bad values fall back with a notice.
- Examples: a list open at first, its summary with their count; choosing one or Escape closes it (`lxExamplesFold`,
  [web-correlation](web-correlation.md)).
- Groupings at the level: `region` (parents below the country, by `parentId`, then `memberOf`: a county's parent is the country, its region a member; `gmatch` uses direct parents only), `size` (population fifths, ADR-0057), `urban`,
  and every categorical indicator `isForbiddenPair` allows (justice × civic/identity never offered).
- Values: published, or per inhabitant through `value-view-per-capita.ts`. Gaps and ungrouped places counted.
- Groups ordered by n (size bands by population), never by value. Categories < 5 places fold into "Other".
  `boxOverlap` → "Boxes overlap" / "apart". `gwithin=1`: medians per group within each size fifth.
- `gmatch=1`: each place against the median of places of the same parent and population fifth in
  other groups (≥ 3, else no difference; fifths over the grouped places shown); per group n, median difference, share
  above, "higher in k of m parents" (`shared/analytics/groups-match.ts`, `groups/groups-match-view.ts`). Not with
  `size` or `region` grouping or without a population.
- Colours: a category's own colour, else categorical slots; never red/green.
- Notes on screen, CSV and PNG: ecological fallacy, no effect, trait notes, gaps; credits of every dataset used.

## Gotchas

- ECharts setup has only line and scatter series: boxes are line series (`stripOptions`).
- The "Every place" table renders only once opened.
