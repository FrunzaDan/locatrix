# Spec kinds and declared checks

## What it is

The spec-file kinds (ADR-0031): one JSON file per dataset, no C#, read by a generic builder; the `checks` block (ADR-0055). Steps: [pipeline-specs](pipeline-specs.md).

## Code (ADR-0060)

- One `ISpecKind` class per kind next to its builder (`Ins/Tempo/TempoLocalityKind.cs`, …): file record, checks,
  builders; listed in its module's `Kinds` (`SpecKindRegistry.All`, sorted; an unknown kind stops the build). A new kind
  = a class + a `Kinds` line + a `$defs`/`oneOf` entry in `dataset-spec.schema.json`. `DatasetSpecLoader` checks what
  all share (`SpecFileChecker`); `DatasetSpecs.Of<T>()` / `Spec<T>(id)` give the specs of one type.

## Kinds

- a TEMPO "by [category,] county and locality" matrix (`tempo-locality`), an annual Eurostat NUTS table
  (`eurostat-regional`), ratios of published indicators (`ratio`) or OSM elements counted per UAT (`osm-count`: `match`/`except` tag conditions, `mergeNested`; ADR-0036), a TEMPO "by
  [category,] county" matrix (`tempo-county`, wave 14: INS's own country, region and county rows; regions without an
  INS row summed from complete counties, `sum` only; `places` maps a label naming no county, e.g. "Mun. Bucuresti
  -incl. SAI" → RO32, with a published note; annual periods only) or the points of an overlay counted per UAT and
  year (`point-count`, ADR-0045: `overlay`, `dateProperty` or `snapshotPeriod`, filters `equals`/`in`/`atLeast`/
  `atMost` checked at start-up against the overlay's `IDeclaredOverlayProperties`, each value named in the
  description; `zero` `none-recorded` or `coverage-gap` + `zeroLabel`; a dependent of its overlay; points outside
  every UAT reported). TEMPO limits: `yearOption: "Anul"` reads only the yearly options of a mixed "Perioade" dimension
  (SOM101E: the year's value is December's); without it, a period dimension whose options do not each name one year
  stops the build. `tempo-county` takes a category right after the place dimension (TFT0522) and `fixed` (wave 20b: dimension label →
  one option, for dimensions besides category/places/years/unit; one category dimension per file, R-14); `eurostat-regional` has
  `notes` and per-indicator `seriesBreaks`; ratios have `denominatorPlacesOnly` and the period rule
  `ins-school-year-label` ("2024" → "2024-2025"). Only the first unit option of a matrix is read (LOC108B floor area).
  Every text `{"en": …, "ro": …}`; ratio period rules `same-year`/`next-year`/`year-of-quarter`/`school-year-ending-in`/
  `school-year-population`/`previous-year` (Y → Y−1: a flow over the stock at the end of the previous year, wave 24 H
  closures per 100 firms) + optional `fromYear`.
  Eurostat: `geoLevels` picks the NUTS codes asked for; an indicator may fix extra dimensions (`filters`, e.g.
  `{"sex": "F", "age": "Y65"}`; every indicator of the file names the same ones) and keep negative values
  (`allowNegative`); a dimension the response has with several codes and the spec does not fix stops the step.
  `gtfs-static` (ADR-0054, wave 17): `feeds` (source id, name, operator, url, site, licence, attribution, `checked`)
  and `partialLabel`; each feed is its own `SourceInfo` (`GtfsFeedSources`); served stops placed by `LowestLevelPlacing`;
  `transit_stops`, `transit_routes`, `transit_departures_weekday` for UATs with a stop only, county/country flagged
  `feed_places_only` unless complete. Average weekday = per trip, its running Mon–Fri dates over the feed's calendar
  span ÷ all Mon–Fri dates of the span; a trip's last call and `pickup_type` 1 are not departures; an expired feed is
  left out (`gtfs.expired`). Period = the build's year. `checks` (wave 21): `range` min 0, `coverage` lau ≥ 100 in `ro-city-transit` (sums do not hold: partial counties).
  Kinds that were C# lists (ADR-0060; `ISpecKind` classes next to their builders: `CensusTableKind`, `LocalBudgetKind`, `RoAdaptClimateKind`; no `checks`):
  `census-table` (`table`, `sheet`, `layout` `county-rows`/`urban-rural-columns`, `headerWords`, `indicators` = INS columns in
  order, each a count of persons, `identities` by indicator id, `xlsxSheet`, `oneConfidentialIssue`), `local-budget` (`level`
  `uat`/`county-council`, `view` `headline`/`revenue`/`titles`/`chapters`/`old`; the indicators are the Ministry table's lines; each
  level needs a `headline` file) and `roadapt-climate` (`code`, `slug`, `name`, `definition`, `unit`, `decimals`, `low`/`high`
  percentile column + label, `bandLabel`; `name`/`definition`/labels are building blocks whose Romanian stays in
  `Core/Localisation/ro/climate.json`). The AEP election lists stay C# (`AepElections`: per-year source and licence logic).
- `table` (ADR-0061, `Sources/Tabular/README.md`): `source`; `input` (`url` or `ckan` {portal, package, resource regex,
  licence}) + `period` (`column` or `year`), or `inputs` [{period, input}]; `format` (csv/xlsx/xls/ods, `sheet`,
  `headerRow`, `delimiter`, `encoding`); `geo` (`column`, `scheme` id/local-code/county-code/nuts/name + `parentColumn`,
  `level`, `places` label → id, `sumUp`); `indicators` (`column` + the usual members, `allowNegative`); `notes`, `checks`;
  closed (no expressions, joins, computed columns); rows left out are reported. `points` (overlays, ADR-0061): a CSV with latitude/longitude columns or a GeoJSON file at
  a dataset spec's path (`<category>/<overlay-id>.json`); shares `input`; members in its README. `checks` (wave 21): `range` only, over the number properties (ids as indicators), run on the features in the overlay step (no periods or levels to sum or cover); the committed files declare 0-100 on the agglomerations' shares except `secondary` (source has -24.31 to 1.2) and min 0 on the plants.

## Declared checks

- a `tempo-locality`, `tempo-county`, `eurostat-regional`, `ratio` or `table` file may have a `checks` block (`sumsTo` from/to levels, `range` min/max, `coverage` level/atLeast, `noRepeatedPeriod` level;
  `indicators`, `severity` (default warning), `comments` for reviewers, never published). `Core/Specs/SpecChecks` runs
  them in the dataset and derived steps (`Core/Pipeline/Steps/`) after the builder, before publishing: issues `check.sums` / `check.range` /
  `check.coverage` / `check.repeated-period`, values never changed. Sums compare only where every part has a value
  (the rest: one info issue); coverage looks only between the level's first and last period (a longer national
  series is no gap). Never loosen a check that fails today; say in `comments` why one is not declared.
- Code-built datasets (wave 21): a builder implements `IDeclaresChecks` (`Core/Specs`; `Checks` null = none) and the dataset step runs the same `SpecChecks.Run` after it. `RangeCheck.NamePlaces` > 0 (code only) makes one issue per dataset: counts per period, the farthest value, that many places by name. The `ro-turnout-*` builders declare 0–100 as a warning (330 values above 100 on 2026-12-07, kept as AEP gives them; cause not stated by AEP).
