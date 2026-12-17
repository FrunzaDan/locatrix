# Relations files: every tested indicator, one row each (ADR-0090)

## What it is

Pipeline step `relations` (Links phase): per country level with ≥ 30 places, the latest values of every indicator the
links step tests, over one sorted list of places, so the browser's Relations tab (and the evidence ladder, ADR-0091)
can set any indicator against every other without loading datasets. Published values only; never a finding.

## Key files / paths

- `Products/Relations/`: `RelationsStep`, `RelationRules` (pure), `RelationsModule`. Contract
  `Locatrix.Domain/Build/Relations.cs` (`RelationsArtifact`, `RelationIndicator`), schema `relations.schema.json`.
- Shared with Links: `TestedIndicators.Wanted`, `LatestValues` (`ReadPeriods(skipCoverageGaps: false)`), `LinksStep.Groups`.
- Pack: `LinkControls`, `LinkFamilies`, `PopulationIndicators`, `RegisterCensus` (RO: `ro-population-uat/population_domicile`
  ÷ `ro-census-2021-uat/resident_population` at 2021). Output `relations/<CC>/<level>.json`.

## How it works

- Indicators: `IndicatorPairs.NotTested` null (no sums, modelled, categorical, band bounds), not of a failed dataset,
  plus the controls; sensitive ones included (the web keeps the pair rules). Latest period with ≥ 30 places; coverage
  gaps kept (as Links found, so ρ matches). Order: dataset id, indicator id. Values rounded to the indicator's decimals.
- `families`: the pack's `LinkFamilies` ids it matches. `inputs`: a ratio spec's term indicators (`ds/indicator`), a
  single population or area denominator left out. `perInhabitant`: the ratio's denominator is one indicator with
  concept `population.*`; observed source rates (Eurostat GDP per inhabitant, …) are not marked (divisor unpublished).
- Earlier period: plain years only; the year closest to 5 before (3–10), the more recent of two equally close, with
  ≥ 30 places; else none.
- `population`: the pack's first `PopulationIndicators` entry with values at the level (RO: domicile, 2026).
  `registerRatio`: register ÷ census at the census year, 3 decimals; omitted for the level when no place has both.
  `parents`: each place's direct parent where the links have a within-parent level (a parent with ≥ 8 places); omitted
  otherwise (RO counties: regions hold ≤ 7).
- Kept by fingerprint (ADR-0038); writes only when content changes. Report `relations.level` (counts, flags, size in
  bytes, time), `relations.unreadable`, `relations.population-missing`.

## Measured (2026-12-17)

- nuts3: 353 indicators × 42 places, 119 per inhabitant, 267 with an earlier period, 286,786 bytes.
- lau: 208 indicators × 3,181 places, 76 per inhabitant, 139 with an earlier period, 5,472,909 bytes (1.7 MB
  gzipped). The step: 0.8 s.

## Gotchas

- Each lau indicator adds about 15 KB (twice that with an earlier period); at 6 MB raw ask the owner before compacting
  (fewer decimals), never drop indicators.
- The shuffle check divides by `population`; per-inhabitant ratios over another population (RO counties: some divide
  by resident population) make it approximate.
