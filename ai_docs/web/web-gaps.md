# Web: the Analytics "Gaps" tab

Read when: you change the Gaps tab.
Last verified: 2026-12-31, 6e21b3c9 and the uncommitted work

## What it is

How far apart the places of one level are on one ranked indicator at every period, and whether the places behind
caught up. Ask and point (ADR-0048 amendment): numbers and chips only, never a verdict sentence.

## Key files

`features/analytics/gaps/` (`@defer`red chunk), `shared/analytics/inequality.ts` (Gini, Lorenz, CV, fifths,
`catchUp`, `ratioBasis`), `features/analytics/gaps-url-state.ts`, `e2e/analytics-gaps*.spec.ts`.

## How it works

- URL: `tab=gaps&gapind=&gaplevel=&gapmeasure=gini|cv|ratio|gap|sd&gapperiod=&gapcatch=1&gapfrom=&gapchange=diff|pct&gapw=1&gtheme=`.
- Gallery theme chips (`gtheme`): the examples' own catalog categories, shown when more than one; an unknown id is
  ignored; example links leave it as it is.
- The gallery and the note are shared with the other tabs (`features/analytics/example-gallery/`). The note stays while the view is about the same indicator, with a way back to
  the example as written; only an exact match is marked. The gallery is open at first; choosing an example or Escape closes it (`lxExamplesFold`, [web-correlation](web-correlation.md)).
- Indicators: `isRanked` only. Levels with ≥ 5 places. Coverage gaps left out and counted.
- Measures over time: a dataset published per year has `gaps/<CC>/<level>/<id>.json` (step `gaps-series`, index
  `gaps/<CC>/index.json`): n, mean, SD, Gini, fifths, values below 0 and break flags per period; CV and ratio derived
  in the browser (`spreadOf`). Then only the shown period is loaded (plus start/end when catching up). Weighted, the file's
  per-period weighted measures are used when their population (dataset version, indicator, period) is the view's own
  choice. Every year is loaded when there is no file for the dataset version, it fails, its periods differ, or its
  weighting differs (guarded by a panel spec).
  The step reads again only the datasets whose inputs changed (`gaps/<CC>/.state.json`; `Products/GapsSeries/README.md`).
  Golden vectors shared by C# and TS: `Locatrix.Tests/Fixtures/analytics/gaps-fixture.json`.
- Per period: n, mean, SD, CV, Gini, bottom and top fifth, top ÷ bottom, top − bottom. Gini/CV/ratio need a ratio
  basis (`total` or `rate`); otherwise SD and the gap, with the reason said; not where a value is negative.
- Top − bottom of a percentage is in percentage points.
- Weight by population (`gapw=1`, rates only, ADR-0070): the catalog's population `concept` of the same year;
  weighted Gini, CV, mean, Lorenz; fifths still count places. No population → disabled with a reason.
- Catching up: x = start value, y = change to the latest period (as value views offer it); chips Spearman ρ, n,
  partial ρ with the links' `size` control, of which only the year at or before the start is loaded (guarded by a spec). Notes: regression to the mean, places left out.
- Catching up and the chips start at the first period after the last break; an earlier `gapfrom` gives the reason, no figures.
- Examples (ADR-0070): `Countries/<CC>/Content/gaps.json` → optional `gaps` in the examples file; the content step
  drops bad ones (`content.invalid`). Examples are unweighted.
- Notes, CSVs and PNG footers carry trait notes, series breaks, coverage gaps and credits.

## Gotchas

- Chrome keeps a closed `<details>`'s content rendered-but-skipped: a transition inside never ends (axe hangs), so
  the gallery draws its cards only while open.
