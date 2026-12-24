# Mipe: EU-funded projects

## What it is

The European-investment ministry's contracted projects: the latest cut-off file per 2014-2020 programme, one row per
SMIS code, columns by header text, places by name (ADR-0046). Each indicator names its `moneyBasis` (contracted or paid).

## Sources

- `mipe-projects` - MIPE, `data.gov.ro/dataset/proiecte-contractate` - OGL-ROU-1.0 (commercial use allowed).

## Builds

`ro-eu-projects` (UAT, county, country; snapshot `2025-08`) and `ro-eu-projects-poim-county`.

Records behind `eu_projects` (ADR-0083, `MipeProjectsBuilder.Items.cs`): one per placed project, `Ref` = SMIS code,
fields programme, status, EU funds (`amountLei`), start – end. Never the beneficiary: a company's project has no title, nor has a title naming a beneficiary or
partner (other than the place's UAT) or a company form. Money indicators have no records.

## Known source defects

- Latest files: 31.08.2025 for POR, POIM, POC, POCU, POAT; 31.12.2024 for POCA, POAD.
- Placed only when the county is one county and the locality a UAT; every other project (multi-county, regional,
  national, no county, locality not a UAT) is reported per programme with count and lei; placed + reported must equal
  the rows.
- POIM has no locality: single-county projects go per county by "Județ" (where carried out, not the seat). POAT is almost all "RO" (not placed).
- POR writes 12 counties as plate codes; a list of localities is never read as its first; a street after the locality
  is cut; Bucharest sectors go to the municipality.
- POAD's title says "31 decembrie 2023", its resource 31.12.2024: the file name wins, warned.
- "EU funds contracted" is the EU part only; "paid" is EU funds and national contribution together, so paid is above
  contracted in 629 of 1,496 UATs (EU against EU: 137). The texts say so.
- Some projects are paid more than was contracted for them, EU and national (POR 534, 49 of them over 10 times; POIM 166).
  The list does not say why. Published as given, reported as `eu_projects.paid_above_contract` (2026-12-24).
- Total eligible value is not published: POCU has no total column and the eligible columns mean different things.

## Adding to it

A new programme: `MipeProjectsBuilder.Lists.cs` (`ParseCutOff`); new aliases in `UatNameMatcher.SourceAliases`.
