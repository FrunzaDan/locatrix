# Stand-outs: far from what size and wealth predict (ADR-0087)

Read when: you change the `standouts` step. The pages: [web-standouts](../web/web-standouts.md).
Last verified: 2026-12-25, 1c49b69d

## What it is

Pipeline step `standouts` (Links phase): per level with ≥ 30 places, each place's indicators whose percentile rank is
far from what the level's link controls (size, wealth) predict, in `standouts/<CC>/<level>.json`. Web:
[web-standouts](../web/web-standouts.md). Places, never people; no verdict; sensitive indicators never fitted.

## Key files / paths

- `Products/Standouts/`: `StandoutsStep`, `StandoutFit`, `StandoutsModule`. Contract `Locatrix.Domain/Build/Standouts.cs`.
  Fixture `Locatrix.Tests/Fixtures/analytics/standouts-fixture.json` = `testing/analytics-fixtures.ts`.

## How it works

- Controls: the link controls named by `ICountryPack.StandoutControlIds` (RO: size, wealth; age is a link control only) for the level at their latest period with ≥ 30 places (RO: size = density;
  wealth = GDP per inhabitant at nuts3, own revenue per inhabitant at lau). Missing control → `standouts.control-missing`
  and a file with no indicators.
- Indicators: the links step's (`IndicatorPairs.NotTested` null), latest period with ≥ 30 places, minus sensitive ones,
  the controls, any other indicator of a control's dataset, and any indicator whose most common value is held by more
  than half the places ("mostly one value"; exactly half is fitted). The browser applies the same rules.
  Coverage gaps and small groups (ADR-0103) are left out place by place, before the fit.
- Fit: percentile ranks (ties averaged), least squares of the rank on the controls' ranks with an intercept, residual SD
  with n − k − 1, z = residual / SD, R². No spread → not fitted.
- Per place: |z| ≥ 3 (`MinAbsZ`, same in the web's `STANDOUT_BANDS`; unrounded; owner, 2026-12-21), largest first, ties by indicator index, ≤ 10. Rounding: ranks 1 decimal, z 2, R² 3,
  SD 2. Issues `standouts.level` (counts every reason), `standouts.control-missing`, `standouts.unreadable`.
