# Anpis: minimum guaranteed income

## What it is

ANPIS's monthly report on the minimum guaranteed income (venitul minim garantat, "ajutor social") per county.

## Sources

- `anpis-vmg` - ANPIS via data.gov.ro, package `vmg` - OGL-ROU-1.0 (CKAN `uk-ogl`; the build fails if it changes);
  commercial use allowed. County aggregates only.

## Builds

`ro-minimum-income-monthly`, `ro-minimum-income-county` (years with all 12 months: beneficiaries = mean, money = sum,
paid lei, current prices) and ratio `ro-minimum-income-per-1000`. No direction, no rank.

## Known source defects (all 72 files, 2026-12-06)

- `;` or `,` delimiters, Windows-1250 or UTF-8, `.` or `,` thousands, `(1.662)` negatives, a header over two lines
  (2021), title lines, a numbering row, a TOTAL row and footnotes (02–08/2022).
- Columns differ by month: "Alte plăţi" 2018–2019, "Beneficiari suspendaţi" until 11/2021, "Suma medie" 01/2018 and
  from 12/2021. A missing column = no value that month.
- 04–07/2018 rows have one unnamed value more than the header: "Alte plăţi" not read.
- 11/2018 (`icc11-2018.csv`) is the child-raising allowance; 04/2019 (`vmg042018.csv`) repeats 04/2018: neither read,
  so 2018 and 2019 have no yearly values.
- ANPIS's "Populaţie" column is not published (per-1,000 uses the catalog's resident population).

## Adding to it

`VmgReport` refuses unknown columns: a new heading needs a `VmgColumn`.
