# Mdlpa/LocalBudgets: UAT and county council budgets

## What it is

Local-government budgets from the ministry's yearly workbooks: 1999-2014 (OGL archive) and 2024 (CC BY) from
data.gov.ro, 2015-2023 from the ministry's own page. One `BudgetLayout` per year range (`LocalBudgetLayouts`).

## Sources

- `mdlpa-local-budgets` - MDLPA via data.gov.ro - CC-BY-4.0; `mdlpa-local-budgets-ogl` - MDRAP - OGL-ROU-1.0.
- `mdlpa-local-budgets-site` - http://www.dpfbl.mdrap.ro/sit_ven_si_chelt_uat.html (raw `mdlpa-dpfbl`) - licence not
  stated (O16; no licence in the site terms, footer "Toate drepturile rezervate"); credit adds "public information,
  reusable with credit (Law 179/2022)" (INS by phone 2026-12-08, Research 06). Only for 2015-2023. Http only (the
  https certificate is expired).

## Builds

10 `local-budget` specs: UAT and county council x headline / revenue / expenditure by title / by chapter / 1999-2005,
1999-2024 with no gap. Ratios: education per pupil, health, transfers per inhabitant, capital, EU and PNRR shares.
They mean "local-budget spending only": what the money pays for is not verified.

## Known source defects

- Columns are found by the number or code row and checked by heading words. A line whose meaning changed gets a new
  id (ADR-0021).
- 1999-2004 are "milioane lei" x 100 (ROL to RON, Law 348/2004).
- 2015 names two sheets without a space (`totalORASE`, `totalCJ`), has a template sheet `macheta`, prints chapter 70.02
  as 69.02 and has an EU column coded "45.02+48.02" (own id). 2023 "total TARA" and Botosani insert unnumbered working
  columns between 1 and 2: dropped, reported. Row totals that break identities (Buzau communes 2018-2019, Giurgiu
  2017, Suceava and Sibiu 2016-2017) are warned and published as printed.
- 2025 is six stacked sheets: no layout yet (`source.edition_not_read`).
- Bucharest = sheet total; county = B+C+D; council = row A. The national council value sums 41 councils per line,
  checked against "total CJ".
- Rows match by SIRUTA, name, a cited rename (`LocalBudgetRenames`, one law per row) or a unique loose match; all
  reported.

## Adding to it

A new year: a `BudgetLayout` if the columns changed (a year without one is reported, not read). A data.gov.ro package
beats the site. A new rename: one line with its law.
