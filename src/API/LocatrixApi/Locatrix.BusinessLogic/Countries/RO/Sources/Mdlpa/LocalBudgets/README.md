# Mdlpa/LocalBudgets: UAT and county council budgets

## What it is

Local-government budgets from the development ministry's yearly workbooks. `LocalBudgetSource` reads 1999-2014 (OGL
archive) and 2024 (CC BY) once; `LocalBudgetReader`/`LocalBudgetWorkbook` parse; `LocalBudgetLayouts` has one `BudgetLayout`
per year range; `LocalBudgetBuilder` builds specs of kind `local-budget` (`LocalBudgetKind`).
`LocalBudgetUatMatcher` and `LocalBudgetRenames` place rows; `LocalBudgetChecks` holds the sum checks.

## Sources

- `mdlpa-local-budgets` - MDLPA via data.gov.ro - CC-BY-4.0; `mdlpa-local-budgets-ogl` - MDRAP - OGL-ROU-1.0.

## Builds

10 specs of kind `local-budget`: UAT and county council x headline / revenue / expenditure by title / by chapter /
1999-2005 (`ro-local-budget-uat`, `ro-local-budget-county-council`, `...-revenue`, `...-expenditure-title`,
`...-expenditure-chapter`, `...-1999-2005`). Ratios in `Products/Ratios`: education per pupil (kindergarten +
pre-university pupils of school year Y-1/Y), health, transfers (VAT 11.02 + subsidies) per inhabitant, capital, EU and
PNRR shares, county-council versions. They mean "local-budget spending only": what the money pays for is not verified.

## Known source defects

- Columns are found by the number or code row and checked by heading words (code only as a reported fallback). A line
  whose meaning changed gets a new id (ADR-0021).
- 1999-2004 are "milioane lei" x 100 (ROL to RON, Law 348/2004).
- Bucharest = sheet total; county = B+C+D; council = row A. The national council value = sum of 41 councils per line (all
  needed; `derivedLevels: [country]`), checked against "total CJ".
- Rows are matched by SIRUTA, else name, else a cited rename (`LocalBudgetRenames`, one law per row), else a unique loose
  match (old spellings, prefixes, abbreviations). All are reported.

## Adding to it

A new year: a `BudgetLayout` in `LocalBudgetLayouts` if the columns changed. A new rename: one line with its law.
