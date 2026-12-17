# Products/GapsSeries: the Gaps tab's measures over time

`GapsSeriesStep` (`--only gaps-series`): for every dataset published per year (ADR-0009), every ranked indicator at
every level with ≥ 5 places, per period: n, mean, SD, Gini, the bottom and top fifths; rates also population-weighted
(`GapsWeights`). Writes `gaps/<CC>/<level>/<dataset id>.json` and `gaps/<CC>/index.json`. Datasets published as one
file are left out. No source of its own.

The formulas are the web app's (`shared/analytics/inequality.ts`); the fixtures
`Locatrix.Tests/Fixtures/analytics/gaps-fixture.json` and `gaps-weighted-fixture.json` are read by both test suites.
Rules: `ai_docs/web-gaps.md`.
