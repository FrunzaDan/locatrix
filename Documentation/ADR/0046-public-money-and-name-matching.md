# ADR-0046: Public money that is not spending, and one name/CUI → UAT matcher

**Status:** Accepted (owner, 2026-12-17); proposed (2026-12-04).

## Decision
- **`IndicatorDefinition.MoneyBasis`** (optional): `allocated`, `contracted`, `paid`, `executed`. Nominal lei of the
  period. The app shows "<basis>: <caveat>" once per card wherever a value is shown and never adds two bases.
- **Never "spending"** in a title unless `executed`. Fixed caveats: "Contract value at signing, not payments";
  "Allocated over several years, not paid"; "Paid in the period"; "A programme's money is not a measure of need or of
  wrongdoing".
- **Cumulative lists** are a snapshot period named by the cut-off date (`"2025-08"`); only the latest snapshot per
  programme, deduplicated by the source's project code.
- **One matcher** (`Countries/RO/Geography/UatNameMatcher.cs`): county + name with optional type ("Comuna", "Oraș",
  "Municipiul", "CL"), the renamed list, villages and Bucharest sectors rolled up through SIRUTA, and CUI → UAT through
  the MF public-entities list (OGL). Each result is exact, fuzzy (info), ambiguous or unmatched (warnings with the
  row's money). A builder publishes how many rows and lei it placed.
- **Rows that are not one UAT** are never spread: county councils go to a county indicator, the rest are reported.
- **Entities under a UAT:** "of which the town hall" and "all public entities seated in the UAT" are two indicators.
