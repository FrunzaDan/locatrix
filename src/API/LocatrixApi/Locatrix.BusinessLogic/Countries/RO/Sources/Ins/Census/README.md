# Ins/Census: the 2021 census

## What it is

Per-UAT tables from the 2021 census (.xls and .xlsx files). `CensusAgeBuilder`, `CensusDwellingsBuilder` and
`CensusBuildingAgeBuilder` are hand-written for their layouts. `CensusTableBuilder` reads any other table described by a
spec file of kind `census-table` (`CensusTableKind`): one indicator per column, in-row sums checked.

## Sources

- `ins-census-2021` - INS - `ins-reuse` (commercial use allowed).

## Builds

`ro-census-2021-uat` (age), `ro-census-2021-dwellings`, `ro-census-2021-building-age` (county only); specs of kind
`census-table` (5): `ro-census-2021-{activity,birthplace,ethnicity,mother-tongue,religion}`. Ratios in `Products/Ratios`.

## Known source defects

- Names only, matched within the county (`UatNameMatcher.Match`, ADR-0046); old spellings and renames in `Renamed`
  (reported). `*` = confidential (that age group left out); `-` = 0. INS's county and ROMANIA rows are used as checks.
- `CensusTableBuilder`: layouts `CountyRows` (table 1.06.2) and `UrbanRuralColumns` (5.29, urban/rural rows checked).
  `FindTableFile` also finds files without "Tabel-" (`1.06_...xls`, `Tabel_5.29.xlsx`).
- 7.8 building age (county only): per sheet the total, 4 types, URBAN and RURAL each with 4 types, by 11 periods = 183
  indicators. No RURAL in Bucharest (no values, never 0). Every block sum and counties-to-ROMANIA sum is checked,
  reported, never corrected.

## Adding to it

A new table: a spec file of kind `census-table` in `Countries/RO/Specs/<category>/ro-census-2021-*.json`. A layout the
kind cannot read: a new layout in `CensusTableBuilder`.
