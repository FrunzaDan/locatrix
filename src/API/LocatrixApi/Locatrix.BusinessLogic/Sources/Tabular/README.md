# Sources/Tabular: declarative tables and point layers

## What it is

New data from one JSON spec file, no C# (ADR-0061). `TabularInput` reads one https `url` or a CKAN resource
(`portal`, `package`, `resource` regex matching exactly one name, `licence` checked every build). No expressions,
joins, computed columns or conditions (R-14). The members are in the schemas (`Core/Specs/`).

- `table` (`TableKind`, `TableBuilder`): a CSV/XLSX/XLS/ODS file, or one per period, to a dataset.
- `points` (`PointsKind`, `PointsOverlayBuilder`): a CSV with latitude/longitude or a GeoJSON of Points to an overlay;
  `municipality`/`uat` come from the pack's lowest-level polygons.

## Sources

None of its own: each spec names its publisher's `*.source.json`. CKAN files are cached under the portal's host.

## Builds

- `table`: none yet. PNRR chargers, teachers by grade and health units need logic the kind does not allow.
- `points` (6): `ro-wastewater-plants` (ANAR, Directive 91/271/EEC report 2022, 1,622 points),
  `ro-wastewater-agglomerations` (Art. 15, 2,978; generated load read with `thousandsSeparator` ","), `ro-cestrin-parking` (927), `-service-areas` (74),
  `-cnair-fuel-parking` (76), `-fuel` (493).

## Known behaviour

- `table`: '.' decimals only, no thousands separators. `points` CSV: `format.decimalSeparator` ('.' or ',') and
  `format.thousandsSeparator` (',', '.' or ' '; wave F) apply to coordinates and number properties; with either, a
  number is sign, digits in groups of three, decimals (no exponent; "12,34" with ',' for thousands is invalid, reported).
  GeoJSON numbers are JSON numbers (no options). `points` reads CSV or GeoJSON only (no XML: no source needs it), one
  row per id.
- Reported, never dropped: rows without place, period, point or id; unmatched places; repeated ids or rows; values
  not of their type; negatives; non-UTF-8 text (the ANAR plants file has three such bytes in one name); points outside
  every area (kept). Empty cells are no value.
- A missing column, an empty result, a changed CKAN licence or a resource pattern matching none or several fails the
  step, so the previous version stays.

## Adding to it

A new table or layer: a spec file. A new member: an ADR-0061 amendment.
