# ADR-0021: Local budget execution (MDLPA tables)

**Status:** Accepted (owner, 2026-12-03: publish every public year; never contact the Ministry)

## Decision
- **One declared layout per year range** (`LocalBudgetLayouts`); headings checked every build; a column matching
  neither heading nor code fails that year (left out and reported).
- **A new indicator id when the meaning changes**; ids span years only where the Ministry's column means the same.
- **ROL → RON** (Law 348/2004): 1999–2004 sheets in "milioane lei" are × 100, rounded to 0.01 lei. Any other
  year/unit pair fails. Amounts are nominal.
- **UAT and county-council datasets are separate.** The county-council national value is a Locatrix sum of the
  councils; a difference from the Ministry's total row is reported (`source.national_total_differs`).
- **Old names** match only by a rename cited to its act (`LocalBudgetRenames`, info `geo.renamed`).
- Every number is a Ministry cell, a ×100 conversion, or a stated sum/difference of cells. Values describe the UAT
  as it was that year.
