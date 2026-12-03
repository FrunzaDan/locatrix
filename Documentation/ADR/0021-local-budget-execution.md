# ADR-0021: Local budget execution (MDLPA tables 1999–2014 and 2024)

**Status:** Accepted (owner decisions 2026-12-03: publish every public year; CC BY 4.0 and OGL-ROU-1.0 are both
acceptable; never contact the Ministry). Implemented by `Datasets/LocalBudgetSource`, `LocalBudgetReader`,
`LocalBudgetLayouts`, `LocalBudgetRenames` and the ten `LocalBudgetBuilder` specs; sources and checks in
`Documentation/Research/01-data-sources.md` §3.5.

## Context
The Ministry of Development, Public Works and Administration (MDLPA, formerly MDRAP) publishes the yearly execution of
every local budget, "Situația privind execuția veniturilor și cheltuielilor bugetelor locale pe unități
administrativ-teritoriale" (Annex 7 in 1999–2005, Annex 24 from 2006), on data.gov.ro in two packages:

| Years | Package | Licence (CKAN id) | Attribution used |
|---|---|---|---|
| 2024 | [politici-fiscale-si-bugetare-locale](https://data.gov.ro/dataset/politici-fiscale-si-bugetare-locale) (one XLSX; same file also in `situatia-veniturilor-si-cheltuielilor-2024`) | CC BY 4.0 (`CC-BY-4.0`) | "Local budgets: MDLPA, via data.gov.ro (CC BY 4.0)" |
| 1999–2014 | [situatia-venituri-si-cheltuieli-uat-uri-1999-2014](https://data.gov.ro/dataset/situatia-venituri-si-cheltuieli-uat-uri-1999-2014) (16 .xls, "Venituri si cheltuieli - anul YYYY") | [OGL-ROU-1.0](https://data.gov.ro/pages/licence) (`uk-ogl`) | "Local budgets 1999–2014: MDRAP (now MDLPA), via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)" (licence section C1) |

2015–2023 are not on data.gov.ro (searched 2026-12-03). Each workbook has national summary sheets (`total TARA`,
`total CJ` …) and one sheet per county with rows T (county total), A (county council), B (municipalities), C (towns),
D (communes). The column set changes almost every year, the classification changed in 2006 (Ordinul MFP 1954/2005),
the 1999–2004 amounts are in old lei, rows before 2009 carry no SIRUTA code, and many UAT names are spelt the old way.

## Options
1. Publish only 2024 (one clean layout). Rejected: the owner wants every public year.
2. Map every year's columns onto the 2024 lines. Rejected: many older columns have no exact 2024 equivalent
   ("Venituri proprii" 1999–2003 leaves out the tax shares; "Alte venituri" depends on which lines a table lists);
   a guessed mapping would publish numbers that do not mean what their label says.
3. **One declared layout per year range, a line id per meaning, every year published** (chosen).

## Decision
- **Layouts.** `LocalBudgetLayouts.All`: 11 layouts — 1999 (15 columns), 2000 (22), 2001–2002 (23), 2003 (23),
  2004 (24), 2005 (27), 2006 (29), 2007–2008 (32), 2009–2010 (34), 2011–2014 (36), 2024 (50). Each column's heading is
  checked against the layout's words on every sheet of every build; a column found only by its budget code is
  reported, a column matching neither fails that year (the year is left out and reported, never misread).
- **A new indicator id when the meaning changes.** Lines of the classification in force since 2006 keep one id
  while code and heading stay the same (e.g. `income_tax_shares` 04.02.01, 2006–2014 and 2024). Lines of the old
  classification, lines whose heading or scope changed, and every "other …" column get an id of their own, named
  with their years (`own_revenue_1999_2003`, `other_revenue_2011_2014`, `services_housing_environment_2006_2010`).
  Headline indicators span years only where the Ministry's own column means the same thing.
- **Units: old lei (ROL) → lei (RON).** Law 348/2004 on the denomination of the national currency
  ([legislatie.just.ro 53757](https://legislatie.just.ro/Public/DetaliiDocument/53757), MO nr. 664 of 23 July 2004),
  art. 1(1): on 1 July 2005 10,000 old lei became 1 new leu; art. 6(1): from that date financial statements are
  prepared only in the new currency. The 1999–2004 sheets state "în milioane lei cu o zecimală" (millions of ROL):
  `LocalBudgetReader.UnitScale` multiplies by 1,000,000 ÷ 10,000 = **100** and rounds to 0.01 lei. The 2005 and
  later sheets state "lei" (RON; art. 6(2) leaves the 2005 annual statements to an order of the finance minister)
  and are read as they are. Any other year/unit pair fails the year. Amounts are nominal (no inflation adjustment).
- **UAT and county-council datasets are separate.** UAT datasets (sections B–D; Bucharest = its whole sheet, the
  general city budget plus the six sectors) have county values = the Ministry's B+C+D subtotals (they include rows
  that match no UAT of today) and a national value = Σ 42 counties. County-council datasets publish row A per county;
  Bucharest has none. Their **national value is the sum of the 41 county councils computed by Locatrix**, line by
  line, only where every council has a value (otherwise none, info `value.national_incomplete`); the indicators
  declare `derivedLevels: ["country"]`, so the app labels it "computed by Locatrix as sums of smaller areas"
  (ADR-0012 style). It is checked against the Ministry's "total CJ" row: equal in 1999, 2010–2014 and 2024; in
  2000–2007 and 2009 the row also holds Bucharest's general budget (2003 title: "TOTAL CONSILII JUDEŢENE ŞI
  CONSILIUL GENERAL AL MUNICIPIULUI BUCUREŞTI"; the difference equals Bucharest's row A), in 2008 it differs from the
  Maramureș and Olt sheets; both reported (`source.national_total_differs`).
- **Own revenue without the income-tax shares** (computed, `formula` set): own revenue minus the tax-share lines the
  table lists "din care" within own revenue — 04.02.01/.04/.05/.06/.07 (2006 on); 31.02.01, 31.02.03 and 32.02
  (wage-tax shares) in 2004–2005, where the result equals current + capital revenue (00.02 + 30.00) in 2004. Not for
  1999–2003: those tables' own revenue already excludes the shares (they are separate revenue lines).
- **Old names.** Rows match by SIRUTA code, then by name in the county, then by a **cited rename**
  (`LocalBudgetRenames`: old name → today's SIRUTA code, one law per row, info `geo.renamed`), then by a unique loose
  spelling match. Rows: Law 35/1996 ([8157](https://legislatie.just.ro/Public/DetaliiDocument/8157)) Pescari →
  Coronini, Bosia → Ungheni, Ieșelnița → Eșelnița, Siliștea Nouă → Siliștea-Gumești, Purani → Vitănești; Law 614/2001
  ([32119](https://legislatie.just.ro/Public/DetaliiDocument/32119)) Unirea → General Berthelot; Law 544/2002
  ([38726](https://legislatie.just.ro/Public/DetaliiDocument/38726)) Viișoara → Alexandru cel Bun; Law 209/2003
  ([43874](https://legislatie.just.ro/Public/DetaliiDocument/43874)) Horodnic → Horodnic de Jos (Horodnic de Sus
  split off); Law 370/2007 ([88242](https://legislatie.just.ro/Public/DetaliiDocument/88242)) Basarabi → Murfatlar;
  Law 150/2011 ([129893](https://legislatie.just.ro/Public/DetaliiDocument/129893)) Brazii → Rădulești; Law 214/2012
  ([142897](https://legislatie.just.ro/Public/DetaliiDocument/142897)) Ciuhoi → Sâniob. Misspellings and short forms
  ("NEGRESTI" for Negrești-Oaș) have no act and stay reported as unmatched (`geo.unmatched`), in county totals only.

## Consequences
- Every published number is a Ministry cell, a ×100 conversion of one, or a stated sum/difference of cells.
- Long series exist only where the meaning is the same; comparisons across 2005/2006 use the headline indicators.
- A new year with a new column set fails loudly until its layout is added; a new rename needs a cited act.
- Values describe the UAT as it was that year (a commune that later lost villages covers them in earlier years).
