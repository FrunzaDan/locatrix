# ADR-0021: Local budget execution (MDLPA tables 1999–2014 and 2024)

**Status:** Accepted (owner, 2026-12-03: publish every public year; CC BY 4.0 and OGL-ROU-1.0 both acceptable; never
contact the Ministry). Sources and checks in `Documentation/Research/01-data-sources.md` §3.5.

## Context
MDLPA (formerly MDRAP) publishes the yearly execution of every local budget (Annex 7 in 1999–2005, Annex 24 from 2006)
on data.gov.ro:

| Years | Package | Licence | Attribution used |
|---|---|---|---|
| 2024 | [politici-fiscale-si-bugetare-locale](https://data.gov.ro/dataset/politici-fiscale-si-bugetare-locale) | CC BY 4.0 | "Local budgets: MDLPA, via data.gov.ro (CC BY 4.0)" |
| 1999–2014 | [situatia-venituri-si-cheltuieli-uat-uri-1999-2014](https://data.gov.ro/dataset/situatia-venituri-si-cheltuieli-uat-uri-1999-2014) | [OGL-ROU-1.0](https://data.gov.ro/pages/licence) (`uk-ogl`) | "Local budgets 1999–2014: MDRAP (now MDLPA), via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)" |

2015–2023 are not on data.gov.ro (searched 2026-12-03). Columns change almost every year, the classification changed
in 2006 (Ordinul MFP 1954/2005), 1999–2004 amounts are in old lei, rows before 2009 have no SIRUTA code. Mapping every
year onto the 2024 lines was rejected: many older columns have no exact equivalent.

## Decision
- **One declared layout per year range** (`LocalBudgetLayouts`, 11 layouts); headings checked every build; a column
  matching neither heading nor code fails that year (left out and reported).
- **A new indicator id when the meaning changes** (e.g. `own_revenue_1999_2003`); ids span years only where the
  Ministry's column means the same.
- **ROL → RON**: Law 348/2004 (legislatie.just.ro 53757), art. 1(1): 10,000 old lei = 1 leu from 1 July 2005. Sheets
  1999–2004 are "milioane lei": × 100, rounded to 0.01 lei. Any other year/unit pair fails. Amounts are nominal.
- **UAT and county-council datasets are separate.** UAT county values = the Ministry's B+C+D subtotals. County-council
  national value = sum of 41 councils computed by Locatrix (`derivedLevels: ["country"]`); differs from the "total CJ"
  row in 2000–2007 and 2009 (includes Bucharest's general budget) and 2008 (`source.national_total_differs`).
- **Own revenue without income-tax shares** (computed, `formula` set), 2004 on.
- **Old names** match by a cited rename (`LocalBudgetRenames`, info `geo.renamed`): Law 35/1996 (8157) Pescari →
  Coronini, Bosia → Ungheni, Ieșelnița → Eșelnița, Siliștea Nouă → Siliștea-Gumești, Purani → Vitănești; Law 614/2001
  (32119) Unirea → General Berthelot; Law 544/2002 (38726) Viișoara → Alexandru cel Bun; Law 209/2003 (43874)
  Horodnic → Horodnic de Jos; Law 370/2007 (88242) Basarabi → Murfatlar; Law 150/2011 (129893) Brazii → Rădulești;
  Law 214/2012 (142897) Ciuhoi → Sâniob (numbers are legislatie.just.ro document ids). Misspellings without an act
  stay `geo.unmatched`, in county totals only.

## Consequences
- Every number is a Ministry cell, a ×100 conversion, or a stated sum/difference of cells.
- A new column set fails loudly until its layout is added; a new rename needs a cited act.
- Values describe the UAT as it was that year.
