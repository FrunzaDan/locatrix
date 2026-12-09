# Links found by the build (ADR-0058)

## What it is

Pipeline step `links`: tests every allowed pair of published indicators per country and level and writes the
strongest to `links.json` (data root), each with n, Pearson r, Spearman ρ, partial ρ per control and a within-parent
sign check. Places, never people; never a cause; no colour or rank.

## Key files / paths

- `Locatrix.BusinessLogic/Products/Links/LinksStep.cs` — step: levels, reading, controls, groups, credits, fingerprint, issues.
- `Products/Links/LinkFinder.cs` — pair loop (bitsets, ranks re-taken per pair), order, caps, controls, within.
- `Products/Links/LinkStatistics.cs` (ranks, r, ρ, partial), `IndicatorPairs.cs` (tested? pair verdict, C# `isForbiddenPair`),
  `RatioInputMap.cs` (ratio inputs from the spec files), `LatestValues.cs` (reads only what is needed), `LinkControlRef.cs`,
  `LinkFamily.cs` (same-measure families: dataset + indicator patterns, exact or one `*` at an end).
- `ICountryPack.LinkControls` (RO: `RomaniaPack`): `size` = population density, `wealth` = GDP per inhabitant (nuts3) /
  own revenue per inhabitant (lau). Ids `size`, `wealth` are used by the web tab: keep them. `ICountryPack.LinkFamilies`
  (RO: `age-structure`, `farmland`, `jobs-and-revenue` (+ INS staff and MF employees per 1,000, wave 24), `firms`
  (wave 24: counts and densities of firms from ONRC, MF, INS and Eurostat; productivity, loss share, median age, sole
  traders' share, closures per 100 firms and Eurostat rates stay out)): pairs true by definition, never tested.
- Contract `Locatrix.Domain/Build/Links.cs` → `links.schema.json`; tests `Locatrix.Tests/Products/Links/`.

## How it works

- Levels: the pack's levels with ≥ 30 places (RO: nuts3 42, lau 3,181; country and nuts2 skipped, info issue).
- Tested indicator: aggregation not `sum`, not modelled, not categorical, not a band bound, dataset not failed; at the
  latest period with values for ≥ 30 places at that level (the level's published values). Split datasets: newest year
  part first, older parts only while an indicator lacks such a period (at most 3).
- Pair left out (first reason counted): same dataset; same catalog category; same indicator id; one family; forbidden
  (justice × civic or identity); shared ratio input (same numerator dataset, a non-population/area denominator, or one
  side's dataset is the other's input; dividing by population or km² does not count as sharing).
- Kept: n ≥ 30, 0.5 ≤ |ρ| < 0.95 (≥ 0.95 = one measure twice, counted); |ρ| desc, n desc, ids; ≤ 25 per unordered
  category pair, ≤ 4 per indicator; cap 300. `PairsStrong` = count before the caps.
- Controls: partial ρ from the three Spearman ρ over places with all three (n ≥ 30); skipped when the control is a side.
- Within: parent level = most common direct parent below the country (RO lau → nuts3; nuts3 has none, `groupLevel`
  null); r inside each parent with ≥ 8 places; same/opposite sign vs overall r.
- Fingerprint: the Links module's code hash (shared + `Products/Links/` + `Products/Ratios/`), geographies, every catalog dataset's version/status,
  controls, ratio inputs, thresholds. A dependent of every dataset: `--only <dataset>` reruns it.
- Build report: `links.level` (counts per reason, time), `links.level-skipped`, `links.unreadable` (warning),
  `links.control-missing` (warning), `links.budget` (warning; 10 min per level).

## Gotchas / conventions

- Coverage-gap flagged values (OSM "none mapped") are kept, as in Correlation 2D, so a link opens with the same r.
- Measured 2026-12-06 (RO): the step ~1.6 s (95 MB of 932 MB read); the whole `build --only links` ~60 s, mostly
  geography loading; CLI peak RSS ~0.8 GB.
- Writes only when the content changes (not `generatedAt`).
