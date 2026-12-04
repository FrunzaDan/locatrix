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
