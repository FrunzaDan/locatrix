# Ins/Census: the 2021 and 2011 censuses

## What it is

Per-UAT tables of the 2021 census (.xls, .xlsx) and the 2011 education table. Age, dwellings, building age and
education have hand-written builders; `CensusTableBuilder` reads any other table described by a `census-table` spec (one indicator per column, in-row sums
checked). Sources: `ins-census-2021`, `ins-census-2011` (see [Ins](../README.md)).

## Builds

`ro-census-2021-uat` (age), `ro-census-2021-dwellings`, `ro-census-2021-building-age` (county only),
`ro-census-2021-villages-uat` (table 1.22, `CensusVillagesBuilder`: localities by size, matched by SIRUTA code), `ro-census-education` (`CensusEducationTables` reads, `CensusEducationBuilder` works out the levels); `census-table`
specs `ro-census-2021-{activity,birthplace,commuting-county,employment-by-activity,ethnicity,mother-tongue,religion}`; shares of 5.16 in
`ro-census-2021-commuting-shares` (by county only, so that a town's page shows its county's).

## Known source defects

- Names only, matched within the county (ADR-0046); old spellings and renames in `Renamed` (reported). `*` =
  confidential (that age group left out); `-` = 0. INS's county and ROMANIA rows are used as checks.
- A confidential cell is not zero (INS hides a small count plus a second cell, often "information not available"):
  `census.confidential-gap` (warning, one per `census-table` with identities) Shares: `ro-census-2021-identity-shares` (ratio spec).
- Layouts `CountyRows` (table 1.06.2), `UrbanRuralColumns` (5.29 and 5.30, urban/rural rows checked) and `Regions` (5.16: only its
  first block, both sexes or the national total before the urban places; regions and counties, no UATs); file names without
  "Tabel-" are found too.
- Table 5.30 hides 5,560 of 60,420 cells, one or two people each: its 19 activities are published as five groups (`columns`).
  A group with a hidden cell is the sum of the visible ones, flagged `at_least`; a hidden cell is never worked out. Its total is
  table 5.29's employed population, so it is only a check. Galați's row is labelled "b" and its name stands on the "Urban" row
  (repaired, `source.label_repaired`).
- 7.8 building age (county only): no RURAL in Bucharest (no values, never 0). Every block and counties-to-ROMANIA sum is checked, never corrected.
- Education: 2011 per UAT (table 16), 2021 per county only (table 3.3.2; INS has no 2021 education table per UAT, never
  estimated). Both among residents aged 10+: 2021 is table 1.03 without 0–9. 2021 values carry `census_method` (series
  break: registers + online/interviews, against census takers in 2011). Shares: `ro-census-education-shares` (ratio spec).
- 2021 illiterates are not published (`census.illiteracy_2021`, warning, so the dataset is "partial"): 6 of INS's 59,763
  illiterate women have a known mother tongue (47,386 of 75,110 men). 2011 is published.
- Table 16 names: 16 that SIRUTA does not have are in `Names2011` with the reason (reported), one a date ("41509" = 23 August).

- 1.22 hides the residents of 68 localities in 59 municipalities: counted as `localities_hidden`, never put in a size
  group or worked out. Bucharest's rows are sectors, so it counts as one locality.

## Adding to it

A new table: a `census-table` spec in `Countries/RO/Specs/<category>/`. A layout the kind cannot read: a new layout in
`CensusTableBuilder`.
