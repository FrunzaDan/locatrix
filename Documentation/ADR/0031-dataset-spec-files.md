# ADR-0031: Datasets of a known kind are JSON spec files, checked at start-up, with their Romanian inline

**Status:** Accepted (owner decision O5, 2026-12-04). Agent S of wave 8 (roadmap workstream B, item 1).

## Context
37 of the published datasets are instances of three generic builders: 10 INS TEMPO "by [category,] county and locality"
matrices (`TempoLocalityBuilder`), 2 Eurostat regional tables (`EurostatRegionalBuilder`) and 25 ratio datasets
(`RatioDatasetBuilder`, ADR-0012). Their definitions were C# records in three files (~1,300 lines), each registered by
hand in `BusinessLogicDependencyInjection.cs`, and their Romanian (ADR-0029) lived apart in `Localisation/ro/*.json`,
keyed by the English. Adding such a dataset meant editing C# in three places plus a translation file; the next data
waves add many more. The owner decided (O5) that a new dataset of a known kind is a file, not code.

## Options
1. **Keep C# records.** Type-checked, but every dataset is a code change and a rebuild, and the Romanian stays apart.
2. **YAML spec files.** Easier to write by hand, but needs a new NuGet package (none is built in).
3. **JSON spec files read strictly by System.Text.Json** (chosen). No new dependency; editors validate against a JSON
   Schema; strict deserialisation into records plus explicit checks gives the same guarantees as the C# compiler gave.

## Decision
- **Where:** `Locatrix.BusinessLogic/Countries/<CC>/Specs/<category>/<dataset-id>.json`, embedded in the assembly
  (like `Localisation/`). The folder gives the country; the file name must be the dataset id, which must start with
  `<cc>-`; the category folder must be the dataset's category.
- **Kinds:** `kind` names the generic builder: `tempo-locality` (matrices, options, `sumOver`, `firstYear`,
  `seriesBreak`), `eurostat-regional` (code, filters in file order, indicator dimension, `sinceYear`, `geoLevels`) and
  `ratio` (numerator/denominator with optional `plus`, `scale`, `period`, `fromYear`, `periodRule`, `excludePlaces`,
  `carriedFlags`, `snapshotDenominator`, `direction`). Bespoke sources (budgets, exams, census, CNAS, MS, vehicles,
  school network, OSM, grid, floods, area, unemployment, POP107D) stay C#.
- **Period rules are named** and implemented once in `Specs/RatioPeriods.cs`: `same-year`, `next-year`,
  `year-of-quarter`, `school-year-ending-in`, `school-year-population`. The old C# rules with a lower bound became
  `same-year` + `fromYear` (1992: the first year of ro-population-uat; 2011: population density). The C# predicate
  "every place but the country" became `excludePlaces: ["RO"]`, so the country code stays in the country's file.
- **Texts:** every text is `{"en": "…", "ro": "…"}`, the English published in the catalog and the other languages
  beside it. A plain string is allowed only where nothing needs translating (no letters, or a unit the app words
  itself: `persons`, `percent`). Every catalog language (a folder of `Localisation/`) is required. The `catalog-texts`
  step (ADR-0029) adds the specs' texts to the translation table as Locatrix's wording; a text also in
  `Localisation/` must have the same translation there (the file's origin is kept). 457 entries and 2 patterns that
  only these datasets used left `Localisation/ro/*.json`; generated notes (matrix names, "Computed by Locatrix
  from …") keep their patterns there.
- **Validation at start-up:** `AddBusinessLogic()` loads every spec (`DatasetSpecs.Embedded`) before any builder runs.
  Each file is deserialised into its kind's record with unknown members disallowed, required constructor members and
  nullable annotations respected and duplicate members rejected, then checked (id and folder, category, levels,
  aggregation, direction, decimals, matrix codes, options, period rules, years, scale, unique ids, a text in every
  language, one translation per English text across files, one file per dataset id). Any problem throws
  `InvalidDataException("Dataset spec <file>: <problem>")`, so the build stops before a download.
- **Schema:** `Specs/dataset-spec.schema.json` (draft 2020-12) documents the format; every spec names it in `$schema`.
  It is not used at run time (no validator package); `SpecSchemaTests` keeps its members, required members and enums
  equal to the records and constants.
- **Registration:** one builder per file, Eurostat and TEMPO first, then the bespoke builders in their old order, then
  the ratios in file order.

## Consequences
- A TEMPO, Eurostat or ratio dataset is one file plus a hand check of `build --only <id>`; reviewers see the English
  and Romanian side by side. A new kind of source still needs C#.
- The converted datasets publish byte-identical observations, versions, catalog entries and translations (checked
  with `build --only` over all 37 against the previous build). The build report's step order changes once (spec
  builders are registered in file order), its contents do not.
- A broken spec now stops the whole build at start-up (an unhandled exception from the composition root), stricter
  than a broken translation file, which fails only the `catalog-texts` step.
- Specs refer to datasets and indicators by id only; a ratio input that is not published fails that ratio's step at
  run time, and a test checks every ratio input against the committed catalog.
- Workstream B item 2 (declared checks) can extend these kinds; more kinds (`ckan-county-series`, `osm-count`, …) are
  added when their builders are made generic.

## Amendment (2026-12-04, wave 9): several series breaks; towns-only matrices
- **`seriesBreaks` replaces `seriesBreak`** in `tempo-locality` files: a list of `{year, code, label}`, each year unique
  and after `firstYear`, and one code with one label across the list (the catalog has one label per flag code). Every
  value of each year gets that break's flag, as before. Needed because `ro-dwelling-stock` now starts in 1990 and its
  stock is rebased on four censuses (1991, 2001, 2011, 2021; `census_rebased`). Only `ro-dwelling-stock` used the old
  member, so no other published file changes. `TempoLocalitySpec.SeriesBreaks`, the loader checks, the schema and
  `SpecSchemaTests` move together.
- **Towns-only matrices:** the locality dimension may be named "Municipii si orase" (GOS102A–GOS105A) as well as
  "Localitati"; nothing else in the layout check changes. Communes then have no value (`source.not_listed`, info), and
  a per-inhabitant ratio of such a count names the counties and the country in `excludePlaces`, because their totals
  cover towns only.

## Amendment (2026-12-04, wave 10): ratio inputs checked at start-up
- **Before:** a ratio input (dataset or indicator id) that no builder publishes failed only that ratio's step at run
  time; a test checked the inputs against the committed catalog.
- **Now:** every dataset builder declares the indicator ids it can publish before it runs (`IDatasetBuilder.IndicatorIds`
  and `IDerivedDatasetBuilder.IndicatorIds`; spec builders from their spec, bespoke builders from the list their draft
  uses, local budgets every line of their view). Putting the pipeline together (`AddBusinessLogic`, the
  `PipelineRunner` factory) runs `Specs/RatioInputCheck`: every numerator, denominator and `plus` line must name a
  dataset some builder builds and an indicator it declares, else `InvalidDataException("Dataset spec <file>: ratio <id>:
  …")` and the CLI stops with exit 2, before any download. All 218 inputs of the 45 ratio specs (104 distinct dataset,
  indicator and `plus` combinations, 50 datasets) are covered, dataset and indicator. What stays a run-time check: whether a build actually publishes a declared indicator (a budget
  line no year's table lists, an exam part with no readable year).
- **Kept true:** the runner fails a step whose draft names an indicator its builder does not declare, so the
  declarations cannot drift from what is published.

## Amendment (2026-12-04, wave 14 (`Documentation/Roadmap/history.md`)): two more kinds

Two kinds were added the same way (one generic builder per kind, strict loader, schema `$defs`, `SpecSchemaTests`
shapes; `DatasetSpecKinds.All` in the schema enum's order):
- `tempo-county` (`Datasets/TempoCountyBuilder`): an INS TEMPO matrix by [category,] county with INS's own country,
  region and county rows; a region without an INS row is summed from complete counties (`sum` indicators only); a 0
  only where the TOTAL proves it; `places` maps a label that names no county to a place id with a published note.
  7 files (road accidents, IGSU interventions, deaths by cause, pensioners, average pension, forest fund, timber).
- `point-count` (ADR-0045): the points of a published overlay counted per UAT and year. 3 files.
The TEMPO matrix-code pattern now allows four digits (`TAN0131`) for both TEMPO kinds.
