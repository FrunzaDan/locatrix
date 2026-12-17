# Links found by the build (ADR-0058)

## What it is

Pipeline step `links`: tests every allowed pair of published indicators per country and level and writes the
strongest to `links.json` with n, Pearson r, Spearman ρ, partial ρ per control and a within-parent sign check.
Places, never people; never a cause; no colour or rank. Web tab: [web-analytics](web-analytics.md).

## Key files / paths

- `Products/Links/`: `LinksStep`, `LinkFinder` (pair loop, caps, controls), `LinkStatistics`, `IndicatorPairs`
  (C# `isForbiddenPair`), `RatioInputMap`, `LatestValues`, `LinkFamily`. Contract `Locatrix.Domain/Build/Links.cs`.
- `ICountryPack.LinkControls` (RO: `size` = population density, `wealth` = GDP per inhabitant at nuts3 / own revenue
  per inhabitant at lau, `age` = ageing index (relations wave); the web uses these ids). `TestedIndicators.Wanted`: the
  tested set, shared with [relations](relations.md). `ICountryPack.LinkFamilies` (RO: `age-structure`, `farmland`,
  `jobs-and-revenue`, `firms`): pairs true by definition, never tested.

## How it works

- Levels with ≥ 30 places (RO: nuts3, lau). Tested indicator: not `sum`, modelled, categorical, a band bound or of a
  failed dataset; its latest period with ≥ 30 places.
- Pair left out (first reason counted): same dataset, same category, same id, one family, forbidden (justice × civic
  or identity), shared ratio input (dividing by population or km² does not count).
- Kept: n ≥ 30, 0.5 ≤ |ρ| < 0.95; ≤ 25 per category pair, ≤ 4 per indicator, cap 300.
- Controls: one partial ρ per control (size, wealth, age), each over places with x, y and that control (n ≥ 30); a
  control that is a side is skipped for that link. 2026-12-17: age holds on 300 of 300 county links; UATs 54 hold, 11 vanish. Within: r inside each parent with ≥ 8 places (RO lau →
  nuts3; nuts3 has none).
- A dependent of every dataset. Report codes `links.level`, `links.level-skipped`, `links.unreadable`,
  `links.control-missing`, `links.budget` (10 min per level). Writes only when content changes.
- Coverage-gap values are kept, as in Correlation 2D, so a link opens with the same r.
- Changes (ADR-0088, `LinkChanges`): a kept link whose periods are plain years gets the longest span of 3–10 years with
  X at px−s and Y at py−s, ≥ 30 places with all four values and every earlier value > 0; % change per side (the
  Correlation tab's change axes, coverage gaps left out) and Spearman ρ in `change` (`kind: percent`).
  `LatestValues.ReadPeriods` reads only those years. Report `links.change`; counts toward the budget. 2026-12-11:
  nuts3 130 of 300, lau 10 of 63.
