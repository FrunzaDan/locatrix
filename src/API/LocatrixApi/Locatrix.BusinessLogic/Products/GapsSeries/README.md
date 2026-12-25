# Products/GapsSeries: the Gaps tab's measures over time

`GapsSeriesStep` (`--only gaps-series`): for every dataset published per year (ADR-0009), every ranked indicator at
every level with ≥ 5 places, per period: n, mean, SD, Gini, the bottom and top fifths; rates also population-weighted
(`GapsWeights`). Writes `gaps/<CC>/<level>/<dataset id>.json` and `gaps/<CC>/index.json`. Datasets published as one
file are left out. No source of its own.

When it runs, only datasets whose own inputs changed are read again; the others keep their files and repeat their issues
(report: `gaps-series.mode`, with the reasons). `gaps/<CC>/.state.json` (never read by the app) records per dataset a key
(`GapsSeriesState.KeyOf`: version, status, definitions, flags, category, licence, levels, credits; for rates also every
population of the country) and each file's SHA-256, plus the code and the places. `--only gaps-series` and `--force`
compute everything. A result that changes for a reason outside this folder: bump `GapsSeriesState.AnalysisVersion` and
pin the new hash in `GapsSeriesStepTests.Golden.cs`.

The formulas are the web app's (`shared/analytics/inequality.ts`); the fixtures
`Locatrix.Tests/Fixtures/analytics/gaps-fixture.json` and `gaps-weighted-fixture.json` are read by both test suites.
Rules: `ai_docs/web/web-gaps.md`.
