# Pipeline sources (5): public money

## What it is

Money datasets of wave 15 (category `public-money`, ADR-0046): each indicator says which amount it is (`moneyBasis`:
allocated, contracted, paid, executed), and places are matched by name through `Countries/RO/UatNameMatcher`. More:
[pipeline-sources-ins](pipeline-sources-ins.md) (local budgets), [pipeline-sources-geo](pipeline-sources-geo.md) (PNRR chargers).

## Sources

- `ro-eu-projects` (`Datasets/MipeProjectsBuilder`, MIPE `data.gov.ro/dataset/proiecte-contractate`, OGL-ROU-1.0):
  the latest cut-off file per 2014–2020 programme (31.08.2025 for POR, POIM, POC, POCU, POAT; 31.12.2024 for POCA,
  POAD), one snapshot `2025-08`; columns found by header text, one row per SMIS code. Indicators: projects, EU funds
  (contracted), paid (EU + national, cumulative). UAT, county and country levels.

- MDLPA programmes (`Datasets/Mdlpa*`, data.gov.ro organisation `mdrap`, CC BY 4.0 or OGL-ROU-1.0 per package):
  `ro-saligny-allocations` (list 2022-11) and `ro-pndl-allocations` (PNDL I/II at 01.10.2018), MoneyBasis allocated;
  `ro-saligny-payments`, `ro-pndl-payments`, `ro-pnrr-mdlpa-payments`, MoneyBasis paid, annual by payment date.
  Allocations and payments are never added together. County councils are a county indicator.

- `ro-seap-contracts` (`Datasets/Seap*`, SEAP "Contracte" quarterly files on data.gov.ro, CC BY 4.0; authorities placed by
  CUI through MF's "Lista entităților publice", OGL-ROU-1.0): contract value and count per UAT (town hall, its
  institutions) and county council, annual from 2022, MoneyBasis contracted. A year is published only when all four
  quarterly files are out.

## Name matching (ADR-0046)

`UatNameMatcher.Match(geography, county, label, issues, localities, tally?, money?)` (and `Resolve` without
reporting): sector → "Județul X" is never a UAT → exact name with type and beneficiary forms dropped (CL, UAT, Primăria,
Cons. Local, Municipiu; TG/RM spelled out; spreadsheet dates read back) → `Renamed` + `SourceAliases` + the country's
aliases → old "î" spelling, a/i fold, article (unique in the county) → a SIRUTA village of exactly one UAT
(`UatLocalities.LoadAsync`) → bracketed former name ("fost X") → ambiguous / unmatched, reported with lei.
`UatMatchTally` writes one `geo.match_tally` issue. New aliases go in `SourceAliases`, never `Renamed` (the four-argument
overload keeps its results). E (MIPE) and F (MDLPA) call it with localities; V (AEP) still keeps `AepTurnout.Aliases` (now also in
`SourceAliases`; switch in wave 16).

## Gotchas

- A project is placed only when its county is one county and its locality a UAT; every other project has one fate
  (multi-county, regional, national, no county, locality not a UAT) reported per programme with count and lei; a
  check errors when placed + reported ≠ the file's rows.
- POIM has no locality column: its single-county projects are published per county by the project's "Județ" (where it
  is carried out, not the beneficiary's seat) in `ro-eu-projects-poim-county` (`MipePoimCountyBuilder`, wave 16; 2,140
  of 2,387 projects, 38.05 of 69.51 bn lei; multi-county, regional and national ones reported; counties + reported =
  total, checked). POAT is almost all "RO" (not placed). MDLPA payment files: one `source.money_split` line per dataset
  per year plus an "all files" line (`MdlpaPaymentsBuilder.SplitLines`; 552 → 24 lines).
- POR writes 12 counties as plate codes (DJ, PH, …); "Județul X" is accepted; a list of localities is never read
  as its first; a street address after the locality is cut; Bucharest sectors go to the municipality.
- POAD's title says "31 decembrie 2023" but its resource is named 31.12.2024: the file name wins, with a warning.
- Total eligible value is not published: POCU has no total column and the eligible columns mean different things
  per programme.
- MDLPA package slugs are arbitrary ("gh", "ff"): packages are found by CKAN organisation `mdrap` plus title, never by
  slug; the licence is checked per package (another licence skips it with a warning). Hidden PNRR sheets are skipped
  (`MdlpaWorkbook` reads sheet visibility). A payment repeated in an overlapping later file is counted once; ADIs,
  partnerships and national bodies (Apele Române, hospitals, universities) are reported with their sums, never placed.
- MDLPA names: a row whose explanation names no county is placed only when one UAT in the country has the name; a
  bare county name is never guessed; Excel turned "1 Decembrie" / "23 August" into dates (read back); a file name's
  year later than its upload falls back to the upload or package title (`source.file_date`). Firm columns are never read.
- SEAP: 7 header layouts (typos, a title row in 2023 T1), date order detected per file, XLS/XLSX/CSV/ODS streamed. A
  contract is keyed by CUI + notice + contract number + kind + date; a later quarter's file wins (58,085 revised values).
  Framework agreements (a ceiling, 580 bn lei) and concessions are left out. Contracts of ≥ 5 bn lei are kept and warned
  (ROMATSA's 125.9 bn lei in 2025 is almost certainly a typo; it is not placed). MF's list is today's snapshot: placement
  uses today's seats for every year.
