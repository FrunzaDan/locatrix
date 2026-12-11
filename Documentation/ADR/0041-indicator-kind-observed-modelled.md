# ADR-0041: Indicator kind (observed or modelled) and scenarios

**Status:** Accepted (owner, 2026-12-04; wave 13; Research 07 ADR 2). Amends ADR-0009 (catalog), ADR-0015
(better/worse colours) and ADR-0037 (place files).

## Context
- Some sources are modelled, not measured: RO-ADAPT climate indices per UAT for 1971–2100 under RCP4.5 and RCP8.5
  (CC BY 4.0). Without a marker, movers would show 2099 as news, ranks would mix scenarios with observations, and the
  "latest period" would be 2100.

## Decision
- `IndicatorDefinition.kind`: `observed` (default, absent in the file) or `modelled`; `scenario` (free text, e.g.
  "RCP4.5") is required when modelled. The loader refuses `modelled` without a scenario. Tags alone were rejected
  (unchecked free text); a separate dataset type was rejected (a second path on every page).
- **Ranks:** a modelled indicator is ranked only against the same indicator, scenario and period; stand-outs,
  "highest" lists and the place page's headline values leave it out.
- **Default period:** the one containing the build year, else the nearest later one, never the last. "Latest" in
  movers, KPIs and freshness means the latest observed.
- **Movers and KPIs** skip modelled indicators; a dashboard tile with one says "includes modelled data".
- **Value views:** no % change; the difference view (ADR-0030 amendment) is offered; per inhabitant / per km² only
  for a modelled sum.
- **Colours:** reference = the country's value for the same scenario and period.
- **Labels** wherever a value is shown (legend, tooltip, dossier, place page, table header, CSV note, PNG footer,
  embed): "Modelled (<scenario>)" in words. The dataset list has an Observed / Modelled filter.

## Consequences
- Older catalogs (no `kind`) read as observed everywhere.

## Amendment (2026-12-04, wave 15): the model band
- `IndicatorDefinition.Band` (optional, `{low, high, label}`) names two indicators of the same dataset that bound
  this one ("10th–90th percentile of the models"); all three share periods, scenario and unit. Band edges are
  published like any indicator but hidden from pickers (`offeredInPickers`) and get no rank, percentile or band rank
  (`PlaceRankPolicy.IsRanked`). The place page, dossier and compare draw the band and print its label. Ranks and
  colours use the central indicator only. A band is never called a confidence interval.
- Wave 15 R checked the RO-ADAPT percentiles are across models (p-min to p-max spread 2.1–2.9 °C in every UAT), so
  the band is published: p25/p75 for temperature and precipitation, p10/p90 for the four indices. RO-ADAPT has no
  national value, so colours use the shown places' average.
