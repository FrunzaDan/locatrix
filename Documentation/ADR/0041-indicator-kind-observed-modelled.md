# ADR-0041: Indicator kind (observed or modelled) and scenarios

**Status:** Accepted (owner, 2026-12-04, "accept the ADRs as proposed"; wave 13 (`Documentation/Roadmap/history.md`); Research 07 ADR 2). Amends ADR-0009
(catalog), ADR-0015 (better/worse colours) and ADR-0037 (place files).

## Context
- Research 07 found sources that are **modelled, not measured**: RO-ADAPT climate indices per UAT for 1971–2100 under
  RCP4.5 and RCP8.5 (CC BY 4.0, wave 15). A projection looks like any other series in today's catalog.
- Today nothing tells the app that a value is a projection: `IndicatorDefinition` has no such field, and
  `TemporalResolution` is `annual | quarterly | monthly | snapshot`. The movers would show 2099 as "news", ranks would
  mix a scenario with observations, the % change would treat model output as a measured trend, and the "latest
  period" would be 2100.
- Wave 13 adds the field before any modelled data exists, so the rules are in place and tested on fake data.

## Options
1. A separate dataset type for projections. Rejected: every page would need a second path.
2. **An optional `kind` and `scenario` on each indicator** (absent = observed), read by every rule that ranks, compares
   or picks a period. Chosen.
3. Tags only (`"modelled"` in `tags`). Rejected: free text, not checked, easy to miss.

## Decision
- `IndicatorDefinition.kind`: `observed` (default; absent in the published file) or `modelled`.
  `IndicatorDefinition.scenario`: free text, required when modelled ("RCP4.5"), absent otherwise. Spec files take both
  per indicator; the loader refuses `modelled` without a scenario.
- **Ranks** (place files, band ranks, Explore and God's Eye positions, stand-outs): a modelled indicator is ranked only
  against the same indicator, scenario and period (as today per indicator); stand-outs, "highest" lists and the
  place page's headline values leave modelled indicators out.
- **Default period** of a modelled indicator: the period that contains the build year, else the nearest later one;
  never its last period. "Latest" in the movers, KPIs and freshness means the latest observed.
- **Movers and KPIs** skip modelled indicators. A dashboard category tile with one says "includes modelled data".
- **Value views:** no % change for a modelled indicator; the difference view (ADR-0030 amendment, 2026-12-04 wave 13)
  is offered; per inhabitant and per km² only when the indicator is a modelled sum (none planned).
- **Colours:** reference = the country's value of the same scenario and period; directions apply as for observations.
- **Labels everywhere a value is shown** (legend title, tooltip, dossier, place page, table header, CSV note row, PNG
  footer, embed): "Modelled (<scenario>)", in words, never colour alone. The dataset list gets a kind filter
  (Observed / Modelled).
- Model spread (p25–p75, p01–p99) and the compare band are left to the RO-ADAPT wave (an amendment then).

## Consequences
- Wave 13 ships the field, the loader rule and the app rules with fake data only; no published value changes.
- Older catalogs (no `kind`) read as observed everywhere.

## Amendment (2026-12-04, wave 15 (`Documentation/Roadmap/history.md`)): the model band

RO-ADAPT publishes, per UAT, period and scenario, a median and other percentiles of its model ensemble (agent R checks
first whether the percentiles are across models or across the UAT's grid cells, and publishes a band only for the
first). Decision: `IndicatorDefinition.Band` (optional, `{low, high, label}`) names two indicators of the same dataset
that bound this one ("10th–90th percentile of the models"); all three share the dataset's periods, scenario and unit.
The band indicators are published like any indicator (downloads, place files) but are not offered in pickers on
their own; the place page, the dossier and Analytics' compare draw the band around the line and say its label. Ranks
and colours use the central indicator only. A band is not a confidence interval and is never called one.

Implemented (wave 15, agents R and S; main session): R found from the data that the percentiles are across the models
(the p-min to p-max spread is 2.1–2.9 °C in every UAT, mountain or flat), so the band is published: p25/p75 for
temperature and precipitation, p10/p90 for the four indices (the files carry different percentiles). The place files
give band edges no rank, percentile or band rank (`PlaceRankPolicy.IsRanked(indicator, datasetIndicators)`); pickers
hide them (`offeredInPickers`). RO-ADAPT has no national value, so colours use the shown places' average.

