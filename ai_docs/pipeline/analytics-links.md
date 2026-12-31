# Links found by the build (ADR-0058, ADR-0101, ADR-0144, ADR-0145)

Read when: you change the `links` step or its rules.
Last verified: 2026-12-31, 6a4b0e72 and the uncommitted work

## What it is

Pipeline step `links`: tests every allowed pair of published indicators per country and level and writes the
strongest to `links.json` with n, Pearson r, Spearman ρ, partial ρ per control and a within-parent sign check.
Places, never people; never a cause; no colour or rank. Web tab: [web-analytics](../web/web-analytics.md).

## Key files / paths

- `Products/Links/`: `LinksStep`, `LinkFinder` (pair loop, years, caps; `LinkFinder.Selection`: mirrors, near-copies, controls), `LinkScan` (its inputs and result), `LinkStatistics`, `IndicatorPairs`
  (C# `isForbiddenPair`), `RatioInputMap`, `LatestValues`, `LinkFamily`. Contract `Locatrix.Domain/Build/Links.cs`.
- `ICountryPack.LinkPairRules` (ADR-0096, `Core/Countries/LinkPairRules.cs`): what the pack leaves out of this step only.
- `ICountryPack.LinkControls` (RO: `size` = population density, `wealth` = GDP per inhabitant at nuts3 / own revenue
  per inhabitant at lau, `age` = ageing index; the web uses these ids). `TestedIndicators.Wanted`: the
  tested set, shared with [relations](relations.md). `ICountryPack.LinkFamilies` (RO: `age-structure`, `farmland`,
  `jobs-and-revenue`, `firms`): pairs true by definition, never tested.

## How it works

- Levels with ≥ 30 places (RO: nuts3, lau). Tested indicator: not `sum`, modelled, categorical, a band bound or of a
  failed dataset; every year with ≥ 30 places is a candidate, by the year's last period (`LatestValues.ReadEarlier`).
- Years (ADR-0101): a pair is tested at the closest years both have, the newest of those (`ClosestYears`). Indicators
  under the pack's `Recent` rule (votes) keep their own period. Controls: the year closest to the pair's newer side
  (`controls[].period` when not the level's own). The report counts the pairs' years apart.
- Pair left out (first reason counted): same dataset, same category, same id, one family, forbidden (justice × civic
  or identity), shared ratio input (dividing by population or km² does not count).
- Pack rules (RO): never tested `ro-turnout-*`, voters' age and sex at local elections and referendums, the Senate's and councils' votes and the mayor's majority (ADR-0131), vote lines "other"
  and "independents"; census groups under 1 % (ADR-0144) and vote shares under 3 % of
  the national value; votes older than one year before their dataset's newest, each election in that window tested on its
  own (`LinkRecency.EveryPeriod`); periods over 10 years apart. Pairings (tested only with their partners):
  `ro-vote-*` with voters' age and sex (same election, round, year; also inside one category), education shares,
  identity shares, income and jobs. Counted in `links.level`; no national value: `links.national-missing`.
- Kept: n ≥ 30, 0.5 ≤ |ρ| < 0.95; ≤ 25 per category pair, ≤ 4 per indicator, ≤ 20 per dataset, cap 300. Pairings count per
  pairing, stand outside the 300, the 20 and the two rules of ADR-0145, and are over the 4 only when both sides are. Mirrored links (a run-off's two shares)
  are dropped (`LinkFinder.IsMirror`).
- ADR-0144, in `LinkPairRules`: `Topics` (identity only against education, health, infrastructure and public money, beside its vote pairing; by the
  indicator's sensitivity), `NotTogether` (nature × nature), `NearCopies` (one link per pair of groups, the strongest; voters' age and sex are no
  group), and more in `NotTested` (noise, crops). `LinkScanOptions.MaxControlLoss` 0.5: a link one control takes more than
  half of is left out before it uses a quota, unless that control is of a side's own `LinkFamilies` family. The tab says so (`linksSelection`).
- ADR-0145, before any quota and outside the pairings only:
  - `ChanceLevel` 0.05: |ρ| at least `LinkStatistics.ChanceBound(n, pairs tested at the level)`, the two-sided critical value for p = 0.05 ÷ pairs
    tested (42 counties: 0.672 with 46,269 pairs, 0.675 with 53,160). `MinRho` 0.5 still holds, so municipalities feel it only where n is small.
  - `LeaveOutMostlyOneValue`: no link where one value holds over half the shared places on a side, the Stand-outs rule. Not in the pairings: it would
    drop the Hungarian and Reformed shares.
- ADR-0145, in the pack: never tested are OpenStreetMap counts per inhabitant (`ro-osm-*` / `*_per_10000`; the distance to a hospital is), population
  density (it is the size control) and age bands of up to ten years. More `NotTogether`: heating × gas or heat supplied, farm jobs × farm workers,
  deaths × life expectancy and infant deaths, births, deaths and natural change × age. Keep these out of `LinkFamilies`: Relations
  reads that list, and a rate in one family with the ageing index would no longer be explained by age. The tab says it in `linksChance`.
- Controls: one partial ρ per control (size, wealth, age), each over places with x, y and that control (n ≥ 30); a
  control that is a side is skipped for that link. Within: r inside each parent with ≥ 8 places (RO lau →
  nuts3; nuts3 has none).
- A dependent of every dataset. Report codes `links.level`, `links.level-skipped`, `links.unreadable`,
  `links.control-missing`, `links.budget` (10 min per level). Writes only when content changes.
- Coverage-gap values are kept, as in Correlation 2D, so a link opens with the same r.
- `middleX` / `middleY`: 40th and 60th percentile of each side over the places counted, for "does this place fit".
- Changes (ADR-0088, `LinkChanges`): a kept link whose periods are plain years gets the longest span of 3–10 years with
  X at px−s and Y at py−s, ≥ 30 places with all four values and every earlier value > 0; % change per side (the
  Correlation tab's change axes, coverage gaps left out) and Spearman ρ in `change` (`kind: percent`).
  Never across a series break of a side (ADR-0106): a shorter span after it, or no `change`. `LatestValues.ReadPeriods`
  reads only those years, all of them for a dataset with breaks. Report `links.change`; counts toward the budget.
