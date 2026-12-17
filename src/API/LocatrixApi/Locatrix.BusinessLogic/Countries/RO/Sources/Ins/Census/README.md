# Ins/Census: the 2021 census

## What it is

Per-UAT tables of the 2021 census (.xls, .xlsx). Age, dwellings and building age have hand-written builders;
`CensusTableBuilder` reads any other table described by a `census-table` spec (one indicator per column, in-row sums
checked). Source: `ins-census-2021` (see [Ins](../README.md)).

## Builds

`ro-census-2021-uat` (age), `ro-census-2021-dwellings`, `ro-census-2021-building-age` (county only); `census-table`
specs `ro-census-2021-{activity,birthplace,ethnicity,mother-tongue,religion}`.

## Known source defects

- Names only, matched within the county (ADR-0046); old spellings and renames in `Renamed` (reported). `*` =
  confidential (that age group left out); `-` = 0. INS's county and ROMANIA rows are used as checks.
- A confidential cell is not zero (INS hides a small count plus a second cell, often "information not available"):
  `census.confidential-gap` (warning, one per `census-table` with identities) counts the residents of UAT rows in no
  published part, the UATs above 5 %, the 3 largest gaps by place id and, per column, what the county rows hold that the
  UAT rows hide (ethnicity: research 2026-12-17, identity.md §5). Shares: `ro-census-2021-identity-shares` (ratio spec).
- Layouts `CountyRows` (table 1.06.2) and `UrbanRuralColumns` (5.29, urban/rural rows checked); file names without
  "Tabel-" are found too (`1.06_...xls`, `Tabel_5.29.xlsx`).
- 7.8 building age (county only): total, 4 types, URBAN and RURAL with 4 types each, by 11 periods = 183 indicators.
  No RURAL in Bucharest (no values, never 0). Every block and counties-to-ROMANIA sum is checked, never corrected.

## Adding to it

A new table: a `census-table` spec in `Countries/RO/Specs/<category>/`. A layout the kind cannot read: a new layout in
`CensusTableBuilder`.
