# Sources/Tabular: declarative tables and point layers

## What it is

New data without code (ADR-0061): one JSON spec file, no C#. `TabularInput` reads the spec's one file: an https `url`,
or a CKAN resource (`portal`, `package`, `resource` = a regex exactly one resource name matches, `licence` = the
package's licence id, checked on every build). No expressions, joins, computed columns or conditions (R-14).
- `table` (`TableKind`, `TableBuilder`, `TablePlaces`, `TableRowLog`, `TableFileReader`): a CSV/XLSX/XLS/ODS file (or
  one per period) → a dataset: `input` + `period` (`column` or `year`) or `inputs`; `format` (`type`, `sheet`,
  `headerRow`, `delimiter`, `encoding`); `geo` (`column`, `scheme` id/local-code/county-code/nuts/name +
  `parentColumn`, `level`, `places` label → id, `sumUp` where every place has a value); `indicators` (`column` + the
  usual members, `allowNegative`); `notes`, `checks`. Headers matched without case or diacritics; '.' decimals only.
- `points` (`PointsKind`, `PointsReader`, `PointsOverlayBuilder`): a CSV with latitude/longitude columns (optional
  one-character `delimiter`) or a GeoJSON of Point features → an overlay at `Countries/<CC>/Specs/<category>/<id>.json`.
  Members: `source`, `input`, `format`, `idColumn`, `nameColumn`, `properties` (`column`, `id`, `name`, `type`
  text/number/date/url, `unit`/`decimals`), `coordinateDecimals`, `notes`, `period` or `dateProperty`, optional `style`
  and `tiles`. `municipality`/`uat` come from the pack's lowest-level polygons.

## Sources

None of its own: each spec names its publisher's `*.source.json` (e.g. `Countries/RO/Sources/Anar/anar-uwwtd`). CKAN
files are cached under the portal's host (`data-gov-ro`).

## Builds

- `table` specs: none yet (`grep -l '"kind": "table"' Countries/*/Specs/*/*.json`). PNRR chargers, teachers by grade and
  health units need logic the kind does not allow, so they stay C# (wave M3).
- `points` specs: `ro-wastewater-plants` (ANAR, Directive 91/271/EEC report 2022, 1,622 points) and
  `ro-wastewater-agglomerations` (the same report's Art. 15 agglomerations, 2,978 points; load in p.e. as text); wave 23: CESTRIN's ArcGIS GeoJSON
  `ro-cestrin-parking` (927), `-service-areas` (74), `-cnair-fuel-parking` (76), `-fuel` (493), a 2020 snapshot.
- `points` limits: '.' decimals only, no thousands separators, CSV/GeoJSON only (no XML), one row per id.

## Known behaviour

- Reported, never dropped: rows without a place, period, point or id; unmatched places (`geo.unmatched`); repeated ids
  or rows; values that do not read as their type; negative values; text that is not UTF-8 (the ANAR plants file has
  three such bytes in one name); points outside every area (`geo.outside`, kept on the map). Empty cells are no value.
- A missing column, an empty result, a changed CKAN licence or a resource pattern matching none or several resources
  fails the step, so the previous version stays published.

## Adding to it

A new table or layer: a spec file (schema `table` or `points`). A new member: an ADR-0061 amendment.
