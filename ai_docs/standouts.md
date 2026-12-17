# Stand-outs: far from what size and wealth predict (ADR-0087)

## What it is

Pipeline step `standouts` (Links phase): per level with ≥ 30 places, each place's indicators whose percentile rank is
far from what the level's link controls (size, wealth) predict, in `standouts/<CC>/<level>.json`. Web:
[web-standouts](web-standouts.md). Places, never people; no verdict; sensitive indicators never fitted.

## Key files / paths

- `Products/Standouts/`: `StandoutsStep`, `StandoutFit`, `StandoutsModule`. Contract `Locatrix.Domain/Build/Standouts.cs`.
  Fixture `Locatrix.Tests/Fixtures/analytics/standouts-fixture.json` = `testing/analytics-fixtures.ts`.

## How it works

- Controls: the link controls named by `ICountryPack.StandoutControlIds` (RO: size, wealth; age is a link control only,
  output byte-identical after it was added) for the level at their latest period with ≥ 30 places (RO: size = density;
  wealth = GDP per inhabitant at nuts3, own revenue per inhabitant at lau). Missing control → `standouts.control-missing`
  and a file with no indicators.
- Indicators: the links step's (`IndicatorPairs.NotTested` null), latest period with ≥ 30 places, minus sensitive ones,
  the controls, any other indicator of a control's dataset, and any indicator whose most common value is held by more
  than half the places ("mostly one value"; exactly half is fitted). The browser applies the same rules.
- Fit: percentile ranks (ties averaged), least squares of the rank on the controls' ranks with an intercept, residual SD
  with n − k − 1, z = residual / SD, R². No spread → not fitted.
- Per place: |z| ≥ 2.5 (unrounded; owner 2026-12-11, was 2), largest first, ties by indicator index, ≤ 10. Rounding: ranks 1 decimal, z 2, R² 3,
  SD 2. Issues `standouts.level` (counts every reason), `standouts.control-missing`, `standouts.unreadable`.
- Size (2026-12-11, at 2.5): nuts3 265 indicators, 13 of 42 places, 36 stand-outs; lau 112 indicators, 329 of 3,181
  places, 463 stand-outs.

## Gotchas

- At |z| ≥ 2 more than half the municipalities listed something (1,825); the owner raised the threshold to 2.5.
