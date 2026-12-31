# Mdlpa/LocalBudgets: UAT and county council budgets

## What it is

Local-government budgets from the ministry's yearly workbooks: 1999-2014 (OGL archive) and 2024 (CC BY) from
data.gov.ro, 2015-2023 and 2025 from the ministry's own page. One `BudgetLayout` per year range (`LocalBudgetLayouts`).

## Sources

- `mdlpa-local-budgets` - MDLPA via data.gov.ro - CC-BY-4.0; `mdlpa-local-budgets-ogl` - MDRAP - OGL-ROU-1.0.
- `mdlpa-local-budgets-site` - http://www.dpfbl.mdrap.ro/sit_ven_si_chelt_uat.html (raw `mdlpa-dpfbl`) - licence not
  stated (no licence in the site terms, footer "Toate drepturile rezervate"); credit adds "public information,
  reusable with credit (Law 179/2022)". Only for 2015-2023 and 2025. Http only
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
  columns between 1 and 2: dropped, reported. Row totals that break identities are warned; one more than 1 % below
  its own lines is withheld (`value.total_withheld`), any other is published as printed.
- Totals smaller than their parts are printed so, not misread: the total-expenditure cell holds the next column's
  amount in Prahova's towns 2008, Giurgiu's communes 2017 and Buzau's communes 2018; Buzau 2019 repeats the 2018 cells and Carei 2008 is blank. The warning names the neighbouring column;
  all withheld, with every ratio of them. Total revenue printed 0 (Satu Mare and Suceava towns 2009, Suceava 2016, Talmaciu 2016-2017) or a
  digit short (Belis 2007, Strehaia 2008) is withheld too. Own revenue above total revenue is left where negative EU
  amounts (45.02, 48.02: returned pre-financing) are counted (2018, 2021 and 2024) and the identity holds.
- Suceava 2017 labels its communes' subtotal "09": an unlabelled row equal to the county total minus the sections read
  is that last section (remark). Vrancea 2008 has no 11.02.04 column (info
  `source.summary_value`); a line with no national UAT value is `value.national_incomplete`.
- 2025 (`Anexa24_2025.xlsx`) has a new form, read by
  `LocalBudgetStacked` (`source.layout_break`, info): six sheets each stack the 42 counties. Each county's three parts are put side by
  side by column number (rows must match one to one, or the year fails); column 22 is in two parts and compared; the
  subtotal sheets become per-county summaries checked against the UAT sheets. No "total TARA" or "total CJ" rows.
- 2025 columns are the 2024 table's (layout `2025` = `Columns2024`): same numbers 1-50, codes and meaning. 42 "Cultua, recreere si religie" is misspelt (read by codes 57 and 67.02,
  reported once). No column changed meaning.
- 2025 column 12 (11.02.07) is "X" (not applicable) on every row: no value is published for that line in 2025, while sums and identity checks read it as 0 (reported).
- 2025 rows give the town hall's fiscal code ("4562923 - MUNICIPIUL ALBA IULIA"), not SIRUTA: matched by name.
- The county council's fund (04.02.05) has a line from 2019, but it is almost empty until 2022 (89 UATs in 2019, none in 2022) and
  full from 2023 (3,106 UATs), when own revenue without the income-tax lines falls: the median UAT has 279 lei per inhabitant in 2018, 393 in
  2019, 571 in 2022, 460 in 2023. The fund most likely stayed in own revenue. Flagged as breaks in 2019 and 2023, UAT headline
  dataset only. A comparison of 2018 with 2024 is refused too, though the two may be alike.
- All breaks are in `LocalBudgetBuilder.Breaks` (line ids, level, year); ratios inherit them. Labels say what the tables show, never why.
  - 2018, UATs: education 15.7 to 4.0 bn lei, personnel 20.3 to 10.4, VAT 11.02.02 17.1 to 5.0, and the two totals. No source for the reason is on disk.
    County councils: education only (1.1 to 0.4).
  - 2025, both levels: own revenue with income tax, and the VAT equalisation line.
    Equalisation money is more on 04.02.04 (own revenue), less on 11.02.06 (UATs 9.4 to 2.3 bn).
  - 11.02.02 dips in 2019 (5.0, 1.6, 5.1 bn): a note, no flag.
- Capital 2024 (title 70, UATs 14.2 to 27.3 bn) rises while title 58 falls to a tenth: a note, no flag.
- 2022, sheet 17 (Dolj): the 104 communes repeat own revenue, 04.02.01 and 04.02.04 of four towns (26 each), total revenue is added up from them.
  `LocalBudgetCopies` withholds those lines for the communes, Dolj and the country (`value.copied_rows`). It looks at every year: three places of a county with
  the same three amounts, one on a line of their own taxes, staff or purchases (grants do repeat by rule: Olt 2014, Mureș 2023); a new case keeps no row until its original is added to `Originals` by hand.
- A year whose workbook cannot be read (damaged, not a workbook, cut-off) is warned (`source.missing_resource`) and
  left out; the other years are built.
- A year with no layout is `source.edition_not_read`; a month other than
  December in "Perioada" is a part-year problem (current-year rule).
- Bucharest = sheet total; county = B+C+D; council = row A. The national council value sums 41 councils per line,
  checked against "total CJ".
- Rows match by SIRUTA, name, a cited rename (`LocalBudgetRenames`, one law per row), a listed misspelling (`LocalBudgetSpellings`; info
  `geo.spelling`) or a unique loose match; all reported.

## Adding to it

A new year: a `BudgetLayout` if the columns changed (a year without one is reported, not read). A data.gov.ro package
beats the site. A new rename: one line with its law; a new misspelling: one line with the SIRUTA code and why.
