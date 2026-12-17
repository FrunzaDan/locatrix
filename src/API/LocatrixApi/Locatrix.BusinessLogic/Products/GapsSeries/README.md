# Products/GapsSeries: the Gaps tab's measures over time

`GapsSeriesStep` (wave F3, plan question 4; `--only gaps-series`): for every dataset published per year (a manifest
with yearly files, ADR-0009), every ranked indicator (not sensitive, not categorical, ADR-0048) at every level with
≥ 5 places, each period the manifest lists: n, mean, population SD, Gini (where defined), the bottom and top fifths
(⌊n/5⌋ places, ties by id: count, mean, median), values below 0 and the period's series-break flag; coverage-gap
values left out and counted per indicator (ADR-0027). Writes `gaps/<CC>/<level>/<dataset id>.json` and the index
`gaps/<CC>/index.json` (dataset version and hash per file). The web app's Gaps tab draws its line over time, chips,
table, notes and CSV from the file and loads only the shown period's yearly file (and the catching-up periods);
with no file for the dataset version it reads every year as before.
Rates (`GapsWeights.IsRate`, the web's rule) also get per period the population-weighted n, mean, CV and Gini, with
the population chosen as the web does (`GapsWeights.Sources`: catalog population `concept`, same year, most places
covered) and named in `populations`; places with no weight counted (`withoutWeight`). The weighted view uses them only
when its own choice is the same dataset version, indicator and population period; otherwise it reads every year. Datasets published as
one file are left out (the tab loads them whole for any period). No source of its own.

The formulas are the web app's (`shared/analytics/inequality.ts`, `summarise`); the fixture
`Locatrix.Tests/Fixtures/analytics/gaps-fixture.json` (and `gaps-weighted-fixture.json`) is read by both test suites. The coefficient of variation and the
fifths' ratio need the indicator's ratio basis and are left to the reader. Rules: `ai_docs/web-gaps.md`.
