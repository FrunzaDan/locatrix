# Products/Standouts: places far from what their size and wealth predict

`StandoutsStep` (ADR-0087, `--only standouts`): for each country and level with ≥ 30 places, every indicator the links
step tests (`IndicatorPairs.NotTested`), minus the sensitive ones, the controls, the other indicators of a control's
dataset, and those whose most common value is held by more than half the places (owner, 2026-12-11), at its latest
period with ≥ 30 places (`LatestValues`), fitted on the pack's link controls that `StandoutControlIds` names (RO: size,
wealth; age is a link control only, relations wave) by
`StandoutFit`: percentile ranks (ties averaged), least squares with an intercept, residual SD with n − k − 1,
z = residual / SD. Places with |z| ≥ 2.5 on an indicator list it (≤ 10, largest |z| first). Writes
`standouts/<CC>/<level>.json`; a level missing a control gets a file with no indicators and a warning. No source of
its own. Rules: `ai_docs/standouts.md`.

Adding: a control in the pack's `LinkControls`; a rule in `StandoutFit`, with a unit test (the fixture
`Locatrix.Tests/Fixtures/analytics/standouts-fixture.json` is shared with the web app).
