# Indicator kind: observed or modelled (ADR-0041)

Read when: an indicator is modelled (a projection) instead of observed.
Last verified: 2026-12-25, 1c49b69d

## What it is

An indicator is observed (default, no `kind`) or modelled: a projection or model output under a named scenario.
Modelled data: the six `ro-roadapt-*` datasets (RO-ADAPT 30-year means, RCP4.5/8.5, with a model band of percentile
bounds) and `ro-climate-uat` (ANM ~1 km grids 1961–2025, ADR-0068, no direction).

## Key files / paths

- Spec: `"kind": "modelled"` + `"scenario"`; one without the other stops the build (`DatasetSpecLoader.IndicatorKindOf`).
- Catalog `IndicatorDefinition.Kind` / `.Scenario`. Place files: `latest` = the period holding the build year, else
  the nearest later (`Products/Places/ModelledPeriods.cs`).
- Web: `core/data/indicator-kind.ts` (`isModelled`, `kindLabel`, `defaultPeriod`); specs use `testing/modelled-data.ts`.

## How it works

- Never ranked against observations; band bounds never ranked (`PlaceRankPolicy.IsRanked`) nor offered in pickers.
- "Modelled (scenario)" in words everywhere it shows (legend, tooltip, table header, dossier, place rows, CSV notes).
- Explore, God's Eye, embed and the correlation tabs open it on `defaultPeriod`.
- Left out of dashboard KPIs and movers, place stand-outs and headlines. No % change: the difference view instead
  ([web-value-views](../web/web-value-views.md)). Colours use the country value of the same scenario and period.
- The scenario is free text and not translated. The dataset list has a `kind=` filter when modelled data exists.
- `ro-climate-uat`: never compare `frost_days` or `tmin_mean` across 2023 (frost days 11 to 13 a year too few after it); `hot_days` and
  `tmax_mean` are fine and carry no break flag (38 ANM stations, 2026-12-22; the ANM module README).
