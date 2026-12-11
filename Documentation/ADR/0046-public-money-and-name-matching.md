# ADR-0046: Public money that is not spending, and one name/CUI → UAT matcher

**Status:** Proposed (2026-12-04, wave 15). Research 07 ADR 3 (its pitfalls and legal limits are now in Research 08).

## Context
- Open money per place exists, but none of it is budget execution: SEAP contracts (CC BY 4.0, 2022–2026, per
  contracting-authority CUI), Anghel Saligny allocations 2022–2028 and payments 2022–2026 (CC BY 4.0), PNDL I/II
  allocations (OGL, state at 2018-10-01) and payments 2019–2026, MDLPA's PNRR payments 2022–2026, MIPE EU project
  lists per locality (OGL, cumulative per cut-off date). Per-UAT budget execution 2015–2023 was not found
  (mfinante.gov.ro refuses tools).
- An allocation is a multi-year promise, a contract value is signed at once, a payment is cash on a date: summing
  them or calling any of them "spending" is wrong.
- None of these files has a SIRUTA code; several builders matched names, each differently.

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

## Consequences
- Per inhabitant comes from the browser view (ADR-0030), small-commune noise noted.
- The matcher is the one place to fix a spelling; its tests use real names from each source.
- Party-alignment views stay questions under ADR-0048's rules.
