# Sources/Tabular: declarative tables and point layers

New data from one JSON spec file, no C# (ADR-0061). `TabularInput` reads one https `url` or a CKAN resource (licence
checked every build). The members are in the schemas (`Core/Specs/`).

- `table`: a CSV/XLSX/XLS/ODS file, or one per period, to a dataset.
- An indicator's `categories` give the codes of a class (1, 2, 3) their words.
- `points`: a CSV with latitude/longitude or a GeoJSON of Points to an overlay.

None of its own sources: each spec names its publisher's `*.source.json`.

## Known behaviour

- `table`: '.' decimals only, no thousands separators. `points` CSV: `format.decimalSeparator` and
  `format.thousandsSeparator` apply to coordinates and number properties.
- Reported, never dropped: rows without place, period, point or id; unmatched places; repeated ids or rows; values
  not of their type; negatives; non-UTF-8 text (the ANAR plants file has three such bytes in one name); points outside
  every area (kept).
- A missing column, an empty result, a changed CKAN licence or a resource pattern matching none or several fails the
  step, so the previous version stays.
