# Mdlpa/LocalBudgets: UAT and county council budgets

## What it is

Local-government budgets from the development ministry's yearly workbooks. `LocalBudgetSource` reads 1999-2014 (OGL
archive) and 2024 (CC BY) from data.gov.ro and 2015-2023 from the ministry's own page (dpfbl.mdrap.ro), once; `LocalBudgetReader`/`LocalBudgetWorkbook` parse; `LocalBudgetLayouts` has one `BudgetLayout`
per year range; `LocalBudgetBuilder` builds specs of kind `local-budget` (`LocalBudgetKind`).
`LocalBudgetUatMatcher` and `LocalBudgetRenames` place rows; `LocalBudgetChecks` holds the sum checks.

## Sources

- `mdlpa-local-budgets` - MDLPA via data.gov.ro - CC-BY-4.0; `mdlpa-local-budgets-ogl` - MDRAP - OGL-ROU-1.0;
  `mdlpa-local-budgets-site` - MDLPA's page http://www.dpfbl.mdrap.ro/sit_ven_si_chelt_uat.html (raw source `mdlpa-dpfbl`) -
  licence not stated (O16; site terms name no licence, footer "Toate drepturile rezervate"; the credit adds "public information, reusable with credit (Law 179/2022)", INS by phone 2026-12-08, Research 06), used only for the years
  data.gov.ro lacks (2015-2023). The site answers over http only (its https certificate is expired).

## Builds

10 specs of kind `local-budget`: UAT and county council x headline / revenue / expenditure by title / by chapter /
1999-2005 (`ro-local-budget-uat`, `ro-local-budget-county-council`, `...-revenue`, `...-expenditure-title`,
`...-expenditure-chapter`, `...-1999-2005`), 1999-2024 with no gap. Ratios in `Products/Ratios`: education per pupil (kindergarten +
pre-university pupils of school year Y-1/Y), health, transfers (VAT 11.02 + subsidies) per inhabitant, capital, EU and
PNRR shares, county-council versions. They mean "local-budget spending only": what the money pays for is not verified.

## Known source defects

- Columns are found by the number or code row and checked by heading words (code only as a reported fallback). A line
  whose meaning changed gets a new id (ADR-0021).
- 1999-2004 are "milioane lei" x 100 (ROL to RON, Law 348/2004).
- 2015-2023 (site files): 2015 names two summary sheets without a space (`totalORASE`, `totalCJ`), has a template sheet
  `macheta`, prints chapter 70.02 with code 69.02 and has one EU revenue column coded "45.02+48.02" (own line id). 2023
  "total TARA" and Botosani insert unnumbered working columns (a check total and its difference) between columns 1 and 2:
  dropped and reported. Row totals that break the identities (Buzau communes 2018-2019 total expenditure 0, Giurgiu 2017,
  Suceava and Sibiu 2016-2017) are reported as warnings and published as printed, like the older years.
- 2025 is on the site as six stacked sheets (not one sheet per county): no layout yet, reported as `source.edition_not_read`.
- Bucharest = sheet total; county = B+C+D; council = row A. The national council value = sum of 41 councils per line (all
  needed; `derivedLevels: [country]`), checked against "total CJ".
- Rows are matched by SIRUTA, else name, else a cited rename (`LocalBudgetRenames`, one law per row), else a unique loose
  match (old spellings, prefixes, abbreviations). All are reported.

## Adding to it

A new year: a `BudgetLayout` in `LocalBudgetLayouts` if the columns changed (a year with no layout is reported, not read).
The site's links are found by `LocalBudgetSource.SiteLinks` ("Anul YYYY"); a year in a data.gov.ro package always wins. A new rename: one line with its law.
