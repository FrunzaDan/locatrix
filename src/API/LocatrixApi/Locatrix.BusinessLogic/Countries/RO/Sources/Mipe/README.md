# Mipe: EU-funded projects

## What it is

The European-investment ministry's list of contracted projects. `MipeProjectsBuilder` (with `.Lists` and `.Placement`
parts) reads the latest cut-off file per 2014-2020 programme, one row per SMIS code, columns found by header text.
`MipePoimCountyBuilder` adds a county view of POIM. Each indicator says which amount it is (`moneyBasis`: contracted or
paid); places are matched by name through `UatNameMatcher` (ADR-0046).

## Sources

- `mipe-projects` - MIPE `data.gov.ro/dataset/proiecte-contractate` - OGL-ROU-1.0 (commercial use allowed).

## Builds

`ro-eu-projects` (UAT, county and country: projects, EU funds contracted, paid EU + national cumulative; one snapshot
`2025-08`) and `ro-eu-projects-poim-county`.

## Known source defects

- Latest files: 31.08.2025 for POR, POIM, POC, POCU, POAT; 31.12.2024 for POCA, POAD.
- A project is placed only when its county is one county and its locality a UAT. Every other project has one fate
  (multi-county, regional, national, no county, locality not a UAT) reported per programme with count and lei; a check
  errors when placed + reported differs from the file's rows.
- POIM has no locality column: single-county projects are published per county by "Județ" (where it is carried out,
  not the beneficiary's seat): 2,140 of 2,387 projects, 38.05 of 69.51 bn lei. POAT is almost all "RO" (not placed).
- POR writes 12 counties as plate codes (DJ, PH, ...); "Județul X" is accepted; a list of localities is never read as
  its first; a street address after the locality is cut; Bucharest sectors go to the municipality.
- POAD's title says "31 decembrie 2023" but its resource is named 31.12.2024: the file name wins, with a warning.
- Total eligible value is not published: POCU has no total column and the eligible columns mean different things.

## Adding to it

A new programme: `MipeProjectsBuilder.Lists.cs` finds each cut-off file (`ParseCutOff`); new name aliases go in
`UatNameMatcher.SourceAliases`.
