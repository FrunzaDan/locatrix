# Ms: hospitals and health units

## What it is

Hospital beds and health units per county from the health ministry and INSP workbooks (.xls and .xlsx), using
`Sources/Ckan` `CountySeries`. `HospitalBedsCountyBuilder` and `HealthUnitsHistoryBuilder` build them.

## Sources

- `ms-hospitals` - Ministerul Sanatatii via data.gov.ro - CC-BY-4.0; `ms-hospitals-ogl` - old MS/yearbook files -
  OGL-ROU-1.0; `insp-hospitals` - INSP via data.gov.ro - CC-BY-4.0.

## Builds

`ro-ms-hospital-beds-county`, `ro-health-units-history`; ratio `ro-ms-hospital-beds-per-1000` in `Products/Ratios`.

## Known source defects

- 2020-2022 beds come from INSP's `unitati-cu-paturi` workbook: three year blocks (`YearBlocks`).
- Yearbook signs follow INS's legend (`HealthUnitsHistoryBuilder.Signs`): "-" not applicable, "..." not available. They
  are no value, never 0, and reported per sign.
- Ratios come in pairs (per resident and per inhabitant by domicile); see [Sources/Ckan](../../../../Sources/Ckan/README.md).

## Adding to it

A new year: `CountySeries` finds the package; a new layout: a block rule in the builder.
