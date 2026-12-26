# Sources/Eurostat: regional statistics

Eurostat's JSON-stat API for NUTS 2 and NUTS 3 tables: `EurostatRegionalBuilder` builds one dataset per spec of kind
`eurostat-regional` (e.g. `ro-gdp-nuts3`). A new table is a spec file; no code.

`sumCounties` adds region and country values from complete counties, for a table with county rows only
(`ro-population-projections-nuts3`). Business demography from 2021 (`ro-eurostat-bd-2021-*`, `bd_hgnace_r`, `bd_size_r`)
stands beside the 2008-2020 files and is not joined to them: another method and other activities.

## Sources

- `eurostat` - European Commission, Eurostat - `eurostat-reuse` (commercial use allowed).

## Known source defects

- JSON-stat `status` becomes the flag; a code without a label is kept and warned (`source.flag_unknown`).
- Eurostat `b` is a series break (`seriesBreak: true`).
- `demo_r_gind3`: too few deaths in Vâlcea in 2011–2024, flagged (`placeFlags`; see [Ins/Tempo](../../Countries/RO/Sources/Ins/Tempo/README.md)).
- `ro-lau-degurba` reads the LAU workbook (kind `table`, not this builder). The file is "LAU 2025", but its `PERIOD` column
  says 2024 for Romania: the period comes from the column.
- Employment by sector ends one year before its total, so some shares lack the last year (noted in the spec).
