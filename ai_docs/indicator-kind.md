# Indicator kind: observed or modelled (ADR-0041)

## What it is

An indicator is observed (the default, published without a `kind`) or modelled: a projection under a named scenario
("RCP4.5"). Modelled values are never ranked against observations. No modelled data is published yet (wave 13).

## Key files / paths

- Spec files: any indicator may say `"kind": "modelled"` with `"scenario": "RCP4.5"`; modelled without a scenario, or
  a scenario on an observed indicator, stops the build at start-up naming the file (`DatasetSpecLoader.IndicatorKindOf`).
- `IndicatorDefinition.Kind` / `.Scenario` (catalog, `JsonIgnore WhenWritingNull`), enum rule `IndicatorKind`.
- Place files: a modelled indicator's `latest` is the place's period containing the build year, else the nearest later
  (`Places/ModelledPeriods.cs`); ranks stay per indicator and period (its scenario); its key adds kind, scenario and
  the build year, so a new year that moves the period recomputes it.
- Web: `utils/indicator-kind.ts` (`isModelled`, `kindLabel`, `defaultPeriod`); specs use `testing/modelled-data.ts`.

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
- Analytics (correlation, compare) still opens a modelled indicator on its latest period (wave 15: `defaultPeriod`).
