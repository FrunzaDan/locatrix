# Anpis: minimum guaranteed income

## What it is

The payments and social inspection agency's (ANPIS) monthly report on the minimum guaranteed income (venitul minim
garantat, "ajutor social"), per county. `VmgReport` reads one month's file, `VmgSeries` reads them all and matches the
counties, `AnpisVmgMonthlyBuilder` and `AnpisVmgYearlyBuilder` publish them.

## Sources

- `anpis-vmg` - ANPIS via data.gov.ro, package `vmg` - OGL-ROU-1.0 (CKAN `uk-ogl`; the build fails if it changes);
  commercial use allowed. County aggregates only, no personal data.

## Builds

`ro-minimum-income-monthly` (every column of every month that has it), `ro-minimum-income-county` (years with all 12
months: beneficiaries = mean of the 12 months, money = sum), and through a ratio spec `ro-minimum-income-per-1000`.
No direction, no rank (like the pension indicators); money has `MoneyBasis` paid (lei, current prices).

## Known source defects (all 72 files read 2026-12-06)

- `;` or `,` delimiters, Windows-1250 or UTF-8, `.` or `,` thousands (`"325,231"`), `(1.662)` negatives, a header
  split over two lines (2021), title lines, a numbering row, a TOTAL row and footnotes (02–08/2022).
- Columns differ by month: "Alte plăţi" 2018–2019, "Beneficiari suspendaţi" until 11/2021, "Suma medie" in 01/2018 and
  from 12/2021. A missing column = no value that month (one info line).
- 04–07/2018: the rows have one value more than the header (the average, unnamed): "Alte plăţi" is not read.
- 11/2018 (`icc11-2018.csv`) is the child-raising allowance ("Medie zile prestaţie"): not read. 04/2019
  (`vmg042018.csv`, no header) repeats 04/2018: not read. So 2018 and 2019 have no yearly values.
- ANPIS's "Populaţie" column is not published (per-1,000 values use the catalog's resident population).

## Adding to it

A new month or layout: `VmgReport` refuses unknown columns, so a new heading needs a `VmgColumn` and its ids.
