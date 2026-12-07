# Indicator kind: observed or modelled (ADR-0041)

## What it is

An indicator is observed (the default, published without a `kind`) or modelled: a projection under a named scenario
("RCP4.5"). Modelled values are never ranked against observations. Modelled data: the six `ro-roadapt-*`
datasets (wave 15 R): 30-year window means (1971-2000, 2021-2050, 2041-2070, 2071-2100) of RO-ADAPT's model median,
RCP4.5 and RCP8.5, each with a model band (`Band`: p25/p75 or p10/p90 of the models); and `ro-climate-uat` (wave 21 C,
ADR-0068): yearly values 1961–2025 from ANM's ~1 km interpolated daily grids, scenario "ANM 1 km", no direction. Band edges are never ranked
(`PlaceRankPolicy.IsRanked(indicator, datasetIndicators)`) nor offered in pickers (`offeredInPickers`).

## Key files / paths

- Spec files: any indicator may say `"kind": "modelled"` with `"scenario": "RCP4.5"`; modelled without a scenario, or
  a scenario on an observed indicator, stops the build at start-up naming the file (`DatasetSpecLoader.IndicatorKindOf`).
- `IndicatorDefinition.Kind` / `.Scenario` (catalog, `JsonIgnore WhenWritingNull`), enum rule `IndicatorKind`.
- Place files: a modelled indicator's `latest` is the place's period containing the build year, else the nearest later
  (`Products/Places/ModelledPeriods.cs`); ranks stay per indicator and period (its scenario); its key adds kind, scenario and
  the build year, so a new year that moves the period recomputes it.
- Web: `core/data/indicator-kind.ts` (`isModelled`, `kindLabel`, `defaultPeriod`); specs use `testing/modelled-data.ts`.

## How it works

- "Modelled (scenario)" in words (never colour alone): legend title (Explore, God's Eye, embed, PNG footer), map
  tooltip (`valueNote`), Explore table header, dossier period, place-page rows, CSV note rows.
- Explore, God's Eye and embed open a modelled indicator on its default period (the one containing the build year).
- Left out: dashboard KPIs and movers, place stand-outs and headlines; the category tile says "Includes modelled data"
  and its latest period counts observations only. No % change; the difference view is offered instead
  ([web-value-views](web-value-views.md)).
- Colours and directions work as for observations, with the country value of the same scenario and period as reference.
- The dataset list has a `kind=` filter, shown only when modelled data exists.

## Gotchas / conventions

- The scenario is free text and not translated.
- Analytics: the correlation tabs (2D, 3D) choose a missing or rejected period with `defaultPeriod` (wave 14 Z);
  Compare plots every period, so it has no default.
