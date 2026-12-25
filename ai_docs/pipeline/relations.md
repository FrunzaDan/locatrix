# Relations files: every tested indicator, one row each (ADR-0090)

Read when: you change the `relations` step or its files. The tab: [web-relations](../web/web-relations.md).
Last verified: 2026-12-25, 1c49b69d

## What it is

Pipeline step `relations` (Links phase): per country level with ≥ 30 places, the latest values of every indicator the
links step tests, over one sorted list of places, so the browser's Relations tab (and the evidence ladder, ADR-0091)
can set any indicator against every other without loading datasets. Published values only; never a finding.

## Key files / paths

- `Products/Relations/`: `RelationsStep`, `RelationRules` (pure), `RelationsModule`. Contract
  `Locatrix.Domain/Build/Relations.cs` (`RelationsArtifact`, `RelationIndicator`), schema `relations.schema.json`.
- Shared with Links: `TestedIndicators.Wanted`, `LatestValues` (`ReadPeriods(skipCoverageGaps: false)`), `LinksStep.Groups`.
- Pack: `LinkControls`, `LinkFamilies`, `PopulationIndicators`, `RegisterCensus` (RO: `ro-population-uat/population_domicile`
  ÷ `ro-census-2021-uat/resident_population` at 2021). Output `relations/<CC>/<level>.json`, and for one chosen pair
  (`RelationsContextFiles`, `RelationsContext.cs`) `<level>.context.json` + `<level>/<dataset>.<indicator>.json`.

## How it works

- Indicators: `IndicatorPairs.NotTested` null (no sums, modelled, categorical, band bounds), not of a failed dataset,
  plus the controls; sensitive ones included (the web keeps the pair rules). Latest period with ≥ 30 places; coverage
  gaps kept (as Links found, so ρ matches). Order: dataset id, indicator id. Values rounded to the indicator's decimals.
- `families`: the pack's `LinkFamilies` ids it matches. `inputs`: a ratio spec's term indicators (`ds/indicator`), a
  single population or area denominator left out. `perInhabitant`: the ratio's denominator is one indicator with
  concept `population.*`; observed source rates (Eurostat GDP per inhabitant, …) are not marked (divisor unpublished).
- Earlier period: plain years only; the year closest to 5 before (3–10), the more recent of two equally close, with
  ≥ 30 places; else none.
- Context file (contract v5; RO lau 55 KB gzip, the whole file 1.8 MB): places, parents, population, register ratio, the
  controls **with** values, every indicator's flags without values, and for an earlier period `earlier {period, path,
  hash}` → one file per indicator (median 6 KB) with its own credits, in the context's place order. Taken from the whole
  file's own numbers. `hash` = SHA-256 (8 hex) of the earlier file's content without `generatedAt` and `hash`; the file
  says it too, so a reader sees a mismatch. Earlier files are written before the context; unnamed ones are deleted.
- `population`: the pack's first `PopulationIndicators` entry with values at the level (RO: domicile, 2026).
  `registerRatio`: register ÷ census at the census year, 3 decimals; omitted for the level when no place has both.
  `parents`: each place's direct parent where the links have a within-parent level (a parent with ≥ 8 places); omitted
  otherwise (RO counties: regions hold ≤ 7).
- Kept by fingerprint (ADR-0038); writes only when content changes. Report `relations.level` (counts, flags, size in
  bytes, time), `relations.unreadable`, `relations.population-missing`.

## Gotchas

- Each lau indicator adds about 15 KB (twice that with an earlier period); at 6 MB raw ask the owner before compacting
  (fewer decimals), never drop indicators.
- The shuffle check divides by `population`; per-inhabitant ratios over another population (RO counties: some divide
  by resident population) make it approximate.
