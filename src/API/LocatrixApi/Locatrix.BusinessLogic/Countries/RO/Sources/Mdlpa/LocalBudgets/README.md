# Mdlpa/LocalBudgets: UAT and county council budgets

## What it is

Local-government budgets from the ministry's yearly workbooks: 1999-2014 (OGL archive) and 2024 (CC BY) from
data.gov.ro, 2015-2023 and 2025 from the ministry's own page. One `BudgetLayout` per year range (`LocalBudgetLayouts`).

## Sources

- `mdlpa-local-budgets` - MDLPA via data.gov.ro - CC-BY-4.0; `mdlpa-local-budgets-ogl` - MDRAP - OGL-ROU-1.0.
- `mdlpa-local-budgets-site` - http://www.dpfbl.mdrap.ro/sit_ven_si_chelt_uat.html (raw `mdlpa-dpfbl`) - licence not
  stated (O16; no licence in the site terms, footer "Toate drepturile rezervate"); credit adds "public information,
  reusable with credit (Law 179/2022)" (INS by phone 2026-12-08, Research 06). Only for 2015-2023 and 2025. Http only
  (the https certificate is expired).

## Builds

10 `local-budget` specs: UAT and county council x headline / revenue / expenditure by title / by chapter / 1999-2005,
1999-2025 with no gap. Ratios: education per pupil, health, transfers per inhabitant, capital, EU and PNRR shares.
They mean "local-budget spending only": what the money pays for is not verified.

## Known source defects

- Columns are found by the number or code row and checked by heading words. A line whose meaning changed gets a new
  id (ADR-0021).
- 1999-2004 are "milioane lei" x 100 (ROL to RON, Law 348/2004).
- 2015 names two sheets without a space (`totalORASE`, `totalCJ`), has a template sheet `macheta`, prints chapter 70.02
  as 69.02 and has an EU column coded "45.02+48.02" (own id). 2023 "total TARA" and Botosani insert unnumbered working
  columns between 1 and 2: dropped, reported. Row totals that break identities are warned and published as printed.
- Totals smaller than their parts are printed so (raw rows checked 2026-12-14), not misread: the form defines total
  expenditure as the sum of the titles ("CHELTUIELI TOTALE (col.14+...+22)" in 2008, "(col.16+17+...+28)" in 2016-2018),
  but the cell holds the next column's amount in Prahova's towns 2008 ("Alte venituri"), Giurgiu's communes 2017
  ("Cheltuieli de personal") and Buzau's communes 2018 ("Alte venituri", typed constants where the other rows keep the
  form's formula); Buzau 2019 repeats the 2018 cells and Carei 2008 is blank. The warning names the neighbouring column;
  capital and EU shares above 100 % follow (108 and 45 values, reported by the ratio's range check). Own revenue above
  total revenue: total revenue printed 0 (Satu Mare and Suceava towns 2009, Suceava 2016, Talmaciu 2016-2017) or a
  digit short (Belis 2007: 322,128 for 3,322,128; Strehaia 2008: 1,989,001 for 19,890,001), all warned; or negative EU
  amounts (45.02, 48.02: returned pre-financing) in 2018, 2021 and 2024, where the identity holds.
- Suceava 2017 labels its communes' subtotal "09": an unlabelled row equal to the county total minus the sections read
  is that last section (remark). Vrancea 2008 has no 11.02.04 column: the county value of that line is the sum of
  Vrancea's rows in the "total municipii/orase/comune" sheets (0 lei), so the national value has it (info
  `source.summary_value`); a line with no national UAT value is `value.national_incomplete`.
- 2025 (`Anexa24_2025.xlsx`, Last-Modified 27 Aug 2026, "Perioada: DEC-2025") has a new form, read by
  `LocalBudgetStacked` (`source.layout_break`, info): six sheets `Sheet1`-`Sheet6` each stack the 42 counties
  ("Judetul: Alba", headings, code row, number row, rows); odd sheets hold county subtotals ("La nivel de judet",
  "Total judet"), even sheets every UAT ("Detaliere pe consiliu, municipii, orase, comune"); sheets 1-2 columns 1-21
  (revenue), 3-4 columns 22-37 (titles), 5-6 columns 22 and 38-50 (chapters). Each county's three parts are put side by
  side by column number (rows must match one to one, or the year fails); column 22 is in two parts and compared; the
  subtotal sheets become per-county summaries checked against the UAT sheets. No "total TARA" or "total CJ" rows.
- 2025 columns are the 2024 table's (layout `2025` = `Columns2024`): same numbers 1-50, codes and meaning. Headers as
  printed (2024 wording in brackets): 1 "VENITURI TOTALE (col.2 + 8 +…+14 + 16+…+ 21)" (the identity checked), 7 "Sume
  repartizate Consiliului Judetean Ilfov" ("Cons Jud"), 12 "…pentru dezvoltarea infrastructurii si a bazelor sportive
  din spatiul rural" ("…finanţarea Programului de dezvoltare…"), 13 "…invatamantului particular si a celui confesional"
  ("…particular sau confesional acreditat"), 29 "…fonduri externe nerambursabile postaderare", 30 "Asistenta sociale"
  and 42 "Cultua, recreere si religie" (misspelt, read by codes 57 and 67.02, reported once), 44 "Locuinte, servicii si
  dezvoltare publica" (2016-2022 wording; 2024 "Servicii şi dezvoltare publică, locuințe, mediu și ape", code 70.02 both).
  No column changed meaning, so no series break flag.
- 2025 column 12 (11.02.07) is "X" (not applicable) on every row: no value is published for that line in 2025 (owner,
  2026-12-14), while sums and identity checks read it as 0 (reported). An "X" on some rows only would read as 0 there.
- 2025 rows give the town hall's fiscal code ("4562923 - MUNICIPIUL ALBA IULIA"), not SIRUTA: matched by name.
- A year whose workbook cannot be read (damaged, not a workbook, cut-off) is warned (`source.missing_resource`) and
  left out; the other years are built.
- 2026: none on the page (2026-12-14). A year with no layout is `source.edition_not_read`; a month other than
  December in "Perioada" is a part-year problem (current-year rule).
- Bucharest = sheet total; county = B+C+D; council = row A. The national council value sums 41 councils per line,
  checked against "total CJ".
- Rows match by SIRUTA, name, a cited rename (`LocalBudgetRenames`, one law per row), a listed misspelling (`LocalBudgetSpellings`, checked
  against SIRUTA 2026; info `geo.spelling`) or a unique loose match; all
  reported.

## Adding to it

A new year: a `BudgetLayout` if the columns changed (a year without one is reported, not read). A data.gov.ro package
beats the site. A new rename: one line with its law; a new misspelling: one line with the SIRUTA code and why.
