# ADR-0030: Values computed in the browser from published values, marked as computed

**Status:** Accepted (2026-12-04, owner: "% change between two periods computed in the browser and marked as
computed"). Complements ADR-0012 (derived datasets, computed by the pipeline) and the rule "never show invented
numbers".

## Context
The correlation tabs (ADR-0028) can only plot published values of one period. Readers ask questions about change
("did places whose population fell lose doctors?"), which need the % change of an indicator between two periods. The
pipeline could publish a change dataset for every indicator and every pair of periods (ADR-0012), but the pairs are
the reader's choice: thousands of combinations, nearly all never looked at. Later the same need comes back for
per-capita toggles (a total divided by a published population).

## Options
1. **Publish every change in the pipeline** (ADR-0012 style). Traceable in the catalog and build report, but the
   number of artifacts grows with the square of the periods, for values almost nobody opens.
2. **Compute in the browser and show the result like a published value.** Cheap, but a reader (or a CSV) could not
   tell a Locatrix calculation from a source's number: against the project's first rule.
3. **Compute in the browser from published values only, by a fixed formula, and mark every computed value as
   computed** wherever it is shown or downloaded.

## Decision
Option 3, with these rules for every value computed in the browser:
- **Inputs:** only values as published (the observation files the app already reads), of the same dataset,
  indicator and place. Never a value typed in, configured or estimated. Coverage gaps (ADR-0027) are not
  measurements: a place with a gap at either input gets no computed value.
- **Formula:** fixed and written in words and symbols. Now only the % change between two periods of one indicator:
  (b − a) / a × 100, with a the earlier period's value and b the later one. A place is left out when either value is
  missing or a ≤ 0 (a change from 0 or from a negative base has no meaning as a percentage); the view says how many
  places were left out and why.
- **Marking:** the axis label and the table header say "% change <a>–<b> (computed)"; the tooltip names both
  periods and both published values; the written reading opens with "computed by Locatrix from the published values
  of <a> and <b>, (b − a) / a × 100; it is not a value the source publishes"; the CSV header says "(computed)", the
  CSV adds both input columns, and its notes say "computed by Locatrix from …" with the formula, the dataset and
  indicator, both periods and the counts left out. A computed value is never shown without one of these marks.
- **Flags:** a computed value carries the source flags of its inputs, each named with its period ("provisional,
  2024"; `changeFlags`), in the tooltip and in a CSV column. A flag never disappears because a value was computed.
- **Credits:** the sources and licences of the inputs apply (the CSV credits are those of the input datasets).
- **References:** a computed value is compared, for colours, with the same computation on the country's published
  values when both exist, else with the average of the places shown; that reference is computed too and named so.
- **Scope:** pure functions in `utils/` with unit tests (`utils/computed-values.ts`); new kinds of computed values
  (per-capita, density) follow the same rules and are added to this list by an amendment.

## Consequences
+ Readers can ask questions about change on any indicator with two periods, with no new artifact.
+ Every computed value is traceable: inputs, formula and periods are in the view and in the CSV.
− The computation is not in the build report; problems (a base of 0, a missing value) are reported in the view instead.
− Logic computed in the browser must be kept in step if the API (Milestone 2) computes the same values.

## Amendment (2026-12-04, owner: wave 11 plan 04f, questions 1–3): per-capita, per km², change maps, playing through time

Accepted by the owner ("yes, your recommendations"). It adds three kinds of computed value to the list above, under the
same rules (published inputs only, fixed formula, marked, flags carried, credits of the inputs, places left out
counted):

- **Change map:** the % change of the shown indicator from a chosen earlier period `a` to the shown period `b`, for
  every place on the map. Same formula as above. Colours compare it with the same computation on the country's
  published values:
  - with a direction (ADR-0015), better is green and worse is red;
  - without one, green above and yellow below;
  - grey means no value.
- **Per capita:** value ÷ population × k.
  - Only for indicators with `aggregation: sum`, and never for a population or area indicator itself.
  - Population: the level's first published population indicator
    (`APP_CONFIG.countryContent.populationIndicators`; domicile for UATs). The reader may pick another one when the
    level has two.
  - Year: the population of the same year as the value. When that year is missing, the latest earlier year, named in
    the label ("per 1,000 inhabitants, population 2024 (computed)").
  - k is 1,000 or 10,000, whichever gives a median of at least 1, and k is named in the label.
  - A place with a missing or zero population is left out and counted.
- **Per km²:** value ÷ area (the level's area indicator, `ro-uat-area/area_km2` and its derived levels). Only
  `aggregation: sum`, never an area indicator itself. Levels without an area indicator do not offer it.
- **Playing through time** is not a computation: it shows published values period after period. Its colour scale is
  fixed over the whole range played, and the legend says so ("one scale for <first>–<last>"), so a colour means the
  same value in every year.

Every one of these is marked "(computed)" in the legend title, table header, tooltip, dossier, CSV (input columns,
formula, periods, counts left out), PNG footer, print and embed views. The pure functions live in
`utils/value-view-change.ts` and `utils/value-view-per-capita.ts`, behind `utils/value-view.ts` (plan 04f, phase 0).

## Amendment (2026-12-04, wave 13 plan 04h; accepted by the owner 2026-12-04): the difference view

Research 07 (`app-design.md` §0, ADR 5): a % change is wrong for temperatures, days, shares and rates ("from 4 % to
6 %" is +50 %, but the reader means +2 points). A fourth computed view:

- **Difference:** value(`b`) − value(`a`) in the indicator's own unit, for every place, with `a` a chosen earlier
  period and `b` the period shown; URL `values=diff&from=<period>`.
- **Unit:** the indicator's unit; when the unit is a percentage the result is in **percentage points** ("pp").
- **Offered** for indicators with `aggregation: none` (rates, shares, means, per-person values) and for every modelled
  indicator (ADR-0041); for `aggregation: sum` the % change stays the only change view. The % change is no longer
  offered for modelled indicators.
- **Colours:** compared with the same difference of the country's published values; with a direction better green,
  worse red; without, green above and yellow below; grey no value. Zero difference is neutral in words ("no change").
- Same rules as the change view: a gap or missing end leaves the place out (counted), flags of either end carried in
  one combined flag, "(computed)" with both periods in legend, tooltip, dossier, CSV (`value_a`, `value_b`, formula),
  PNG footer and embed. Pure function in `utils/value-view-difference.ts`, behind `utils/value-view.ts`.
