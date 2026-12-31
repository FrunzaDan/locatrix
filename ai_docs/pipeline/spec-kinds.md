# Spec kinds and declared checks

Read when: you write or change a `*.source.json` or spec file and need its kind's members or checks.
Last verified: 2026-12-31, 6e21b3c9 and the uncommitted work

## What it is

Spec-file kinds (ADR-0031, ADR-0060): one JSON file per dataset in `Countries/<CC>/Specs/**`, read by a generic
builder; plus the `checks` block (ADR-0055). How to add data: [pipeline-specs](pipeline-specs.md).

## Code

- One `ISpecKind` class per kind next to its builder (e.g. `Ins/Tempo/TempoLocalityKind.cs`), listed in its module's
  `Kinds` (an unknown kind stops the build). New kind = class + `Kinds` line + a `$defs`/`oneOf` entry in
  `dataset-spec.schema.json`. `DatasetSpecLoader` runs shared checks (`SpecFileChecker`); `DatasetSpecs.Of<T>()`.
- Every text is `{"en": …, "ro": …}`.

## Kinds

- Every `tempo-*` and `eurostat-regional` indicator gets `table` (ADR-0084): the TEMPO matrix with its classic-interface
  page (`TempoClient.Table`, `…/tempoins/index.jsp?page=tempo3&lang=ro&ind=<code>`) or the Eurostat code with its data
  browser page. Optional `listing` (`{}` or `{"related": {"dataset", "indicator"}}`) on a summed count that is not money
  marks a count whose source gives only totals (`SpecFileChecker.ListingOf`); the catalog drops a related list that is
  not published (`items.related-missing`).
- `tempo-locality` / `tempo-county`: TEMPO matrices by locality or county; `indicators[].seriesBreaks` for one
  indicator (moved to the next year with values). `tempo-county` sums regions from complete counties, maps odd labels with `places` (with a published note), takes `fixed` (dimension → one option; one category
  dimension per file). `yearOption: "Anul"` reads only yearly options of a mixed period dimension. Only the first
  unit option is read, unless `indicators[].unitOption` names one.
- More of `tempo-county` (ADR-0130): `sumMonths` (months to whole years; an unfinished year is left out,
  `source.partial_year`), `indicators[].continuedBy` (`matrix`, `fromYear`, `option`, `fixed`: later years from the matrix that
  replaced this one; its `fixed` replaces the file's), `unplaced` (the row without a county: in the national total only),
  `withheld` (ADR-0133: `places`, `year`, optional `toYear` and `indicators`, note: a value known to be wrong is left out and reported; `tempo-locality` too),
  `perUnitOf` (a yield has no value where its area is 0).
- `tempo-locality` writes 0 for a missing row beside a total, except for a large part that vanishes while its total stays (`value.zero_not_believed`);
  `partsCanEnd: true` where a part can really end (a hotel, public dwellings).
- `placeFlags` in `tempo-locality`, `tempo-county` and `eurostat-regional` (ADR-0129, ADR-0130, `Core/Specs/PlaceFlag.cs`): a
  remark on some places in some years stands on those values. Optional `indicators` and `placesWithin`. Beside another flag
  the codes join as `a+b` and the labels as "x, y"; the joined label needs its own row in `Core/Localisation/ro/`. A ratio
  passes it on only when its `carriedFlags` names the code.
- `tempo-national`: TEMPO matrices without a place dimension (country only). Each indicator's `at` names one option per
  dimension, the unit too when there are several (an open one stops the step); `seriesBreaks` per indicator; no sums, no zeros.
- `eurostat-regional`: `geoLevels`, per-indicator `filters` (same dimensions for all), `allowNegative`, `notes`,
  `seriesBreaks`; an unfixed multi-code dimension stops the step. `sumCounties`: counts given by county only are added to regions and country.
- `ratio`: period rules `same-year`, `next-year`, `previous-year`, `year-of-quarter`, `year-of-month`, `school-year-ending-in`,
  `school-year-population`, `ins-school-year-label`; `denominatorPlacesOnly`, `fromYear` (members: pipeline-specs).
  `indicators[].maxValue` withholds a value above a possible maximum (`derived.above-maximum`, ADR-0133), never caps it.
  `smallGroup` (ADR-0103) where the denominator counts people or firms: `{}` flags values over fewer than 20; `counts` names
  both counts for "3 of 11" (plain inputs, `same-year`), `unit` what is counted, `unrankedAt` + `label` levels never ranked.
- `osm-count` (ADR-0036): `match`/`except` tag conditions, `mergeNested`.
- `point-count` (ADR-0045): `overlay`, `dateProperty` or `snapshotPeriod`, filters `equals`/`in`/`atLeast`/`atMost`
  (checked against the overlay's declared properties), `zero` `none-recorded` | `coverage-gap`; points outside every
  UAT reported.
- `gtfs-static` (ADR-0054): `feeds` (each its own source), weekday departures per UAT with a stop; expired feeds left
  out (`gtfs.expired`); a calendar over ten years is averaged from the build date to the end of its dated service with
  the most trips (of those ending within ten years), or one year if all are open-ended (`gtfs.calendar-clipped`).
- `census-table`: one indicator per column, or, with `columns` (the table's number of columns), each indicator names the columns
  it adds up and `columnSums` checks the rows; a sum with a hidden cell is flagged `at_least`. Layouts `county-rows`,
  `urban-rural-columns`, `regions` (no UATs; the first block, before the sexes or the urban places).
- `census-table`, `local-budget`, `roadapt-climate`: other members in their `ISpecKind` classes; no
  `checks`. AEP elections stay C# (`AepElections`).
- `table` / `points` (ADR-0061, members in `Sources/Tabular/README.md`): `source`; `input` (`url` or `ckan`) + `period`,
  or `inputs`; `format`; `geo` (`column`, `scheme` id/local-code/county-code/nuts/name, `places`, `sumUp`);
  `indicators` (`categories`: words for the codes of a class); closed, rows left out are reported. `points` takes lat/lon CSV (`decimalSeparator`,
  `thousandsSeparator`) or GeoJSON; no XML.

## Declared checks

- `tempo-*`, `eurostat-regional`, `ratio`, `table` may declare `checks`: `sumsTo`, `range`, `coverage`,
  `noRepeatedPeriod`, `step` (a place changing more than `maxFactor` × from its previous period, both > 0: a break the
  source does not flag; `check.step`; code builders too, e.g. teachers); `severity` (default warning); `comments` (never published). `points`: `range` only.
- `Core/Specs/SpecChecks` runs them after the builder, before publishing: `check.sums`, `check.range`,
  `check.coverage`, `check.repeated-period`; values never changed. Sums compare only where every part has a value;
  coverage looks between the level's first and last period.
- `check.between` runs on every rate of every dataset, undeclared: a region's value must lie between its counties' lowest and highest.
- Code builders declare checks through `IDeclaresChecks`; `RangeCheck.NamePlaces` names the farthest places.
- Never loosen a check that fails today; say in `comments` why one is not declared. A check may be narrowed
  (`indicators`, `fromYear`) or removed only with a `comments` line citing why the data cannot meet it; a source
  defect stays reported. `tempo-county` indicators may carry their own `fixed` (one query per set; SCL109B cross).
