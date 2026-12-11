# ADR-0087: Stand-outs: places far from what their size and wealth predict

**Status:** Proposed (analytics wave, 2026-12-11). Builds on ADR-0058 (controls), ADR-0066 (percentile ranks).

## Context
"Is this place unusual?" is unfair without context: a big rich city is expected to have more of nearly everything.
The correlation residual map fits one X; readers want "given its size and wealth".

## Decision
- **Method (one for pipeline and browser):** for an indicator at its latest period and a level, take the places with
  the indicator and every control of the level (the pack's link controls: `size`, `wealth`). Turn each into a
  percentile rank (0–100, ties averaged). Fit rank(indicator) on the controls' ranks by least squares with an
  intercept; residual SD with n − k − 1 degrees of freedom; z = residual / SD; R² reported. Fixture:
  `Locatrix.Tests/Fixtures/analytics/standouts-fixture.json` (same numbers in `testing/analytics-fixtures.ts`).
- **Tested indicators:** as the links step (not `sum`, observed, not categorical, not a band bound, n ≥ 30) and
  **never sensitive** (civic, justice, identity: no rank, ADR-0048), never a control itself.
- **Artifact:** `standouts/<CC>/<level>.json` (`StandoutsArtifact`): controls, |z| threshold 2, every indicator's n,
  R², residual SD; per place up to 10 stand-outs, largest |z| first.
- **Web:** a place-page section "Where it stands out for its size and wealth" (rank, expected rank, z, the value from
  the place file, source chip; "above / below what places of its size and wealth usually show") and an Analytics tab
  "Stand-outs" (keys `soind`, `solevel`, `soperiod`, `sodir`) that fits any non-sensitive indicator in the browser:
  map of z (±1, ±2 bands), R² and n chips, the places furthest above and below, table and CSV.
- **Ask and point:** no verdict; the note says a stand-out can be a data error, a one-off, a definition, or real.
  Colours: with a direction, better than expected green and worse red; without one, above green and below yellow.

## Consequences
- One file per level (municipalities: ~3,000 places × ≤ 10 entries). The place page gains a section of "what is
  special here", the spiciest question readers ask, answered with numbers only.

## As built (analytics wave, 2026-12-11)
- Also never fitted (assumed in the wave, after the first run flagged 83 % of municipalities, most on indicators where
  most places are 0): an indicator whose most common value is held by more than half the places (exactly half is
  fitted), and any other indicator of a control's dataset. The browser applies the same two rules.
- Owner, 2026-12-11: the threshold is |z| ≥ 2.5 (at 2, 1,825 of 3,181 municipalities listed one). RO at 2.5: nuts3 265
  indicators, 13 of 42 places; lau 112 indicators, 329 of 3,181 places, 463 stand-outs. The map's bands are ±1 and ±2.5. Place-page heading "Its largest deviations for its size and wealth".
