# ADR-0046: Public money that is not spending, and one name/CUI → UAT matcher

**Status:** Proposed (2026-12-04, wave 15 (`Documentation/Roadmap/history.md`); the owner started wave 15 with "ok.
proceed" after the recommendations). Research 07 ADR 3 (`public-money.md`, `spending-politics.md`).

## Context
- Open money per place exists, but none of it is budget execution: SEAP procurement contracts (CC BY 4.0, 2022–2026,
  per contracting authority CUI), Anghel Saligny allocations 2022–2028 and payments 2022–2026 (CC BY 4.0), PNDL I/II
  allocations (OGL, state at 2018-10-01) and payments 2019–2026, MDLPA's PNRR payments 2022–2026, MIPE lists of EU
  projects per locality (OGL, cumulative, per cut-off date). Per-UAT budget execution 2015–2023 was not found
  (mfinante.gov.ro refuses tools; the owner checks in a browser).
- An allocation is a promise over several years, a contract value is signed at once and spent over years, a payment
  is cash on a date. Summing them, or calling any of them "spending", is wrong.
- None of these files has a SIRUTA code. They name a UAT (with or without "Comuna", "CL", "Municipiul"), a county
  sheet or column, or a CUI that the MF list of public entities (OGL) ties to a UAT name. Several builders already
  match names (`CensusAgeBuilder.MatchUat`, museums, PNRR chargers), each a little differently.

## Options
1. **A money basis on every money indicator and one shared matcher.** Each indicator says what its lei are
   (`moneyBasis`: allocated, contracted, paid, executed); the web app prints the basis and its caveat beside every
   value. One country-pack matcher does county + name (+ type) → UAT, and CUI → UAT through the MF list, and reports
   every non-exact match.
2. A label in each title only, with a matcher per builder. Titles drift; matching rules differ by source.
3. Wait for budget execution. Leaves the open money unused.

## Decision
Option 1:
- **`IndicatorDefinition.MoneyBasis`** (optional): `allocated` (a programme's assigned sum, multi-year), `contracted`
  (contract value at signing), `paid` (payments made in the period), `executed` (budget execution). Absent: not
  money, or an existing budget dataset (`executed` is set on the local budgets when they move to `public-money`).
  Values are nominal lei of their period; the web app shows "<basis>: <caveat>" wherever a value is shown, once per
  card, and never adds two bases together (correlation and compare may set them side by side).
- **Never "spending"** in a title unless the basis is `executed`. Fixed caveats: "Contract value at signing, not
  payments"; "Allocated over several years, not paid"; "Paid in the period"; "A programme's money is not a measure of
  need or of wrongdoing".
- **Cumulative lists** (EU projects, allocations) are published as a snapshot period named by their cut-off date
  (`"2025-08"`), with the date in the notes; only the latest snapshot of each programme is used (no double counting
  across cut-offs), deduplicated by the source's project code.
- **One matcher** in the country pack (`Countries/RO/UatNameMatcher.cs`, ADR-0032): county + name, an optional
  type ("Comuna", "Oraș", "Municipiul", "CL"), the `Renamed` list (moved from `CensusAgeBuilder`), villages and
  Bucharest sectors rolled up to their UAT through SIRUTA's parents, and CUI → (county, UAT name) through the MF
  public-entities list. Every result is exact, fuzzy (reported as info), ambiguous or unmatched (reported as warnings,
  with the row's money). A builder publishes how many rows and lei it placed, and the rest stays in the build report.
- **Rows that are not one UAT** (county councils, associations, national bodies) are never spread over UATs: county
  councils go to a county indicator ("county council"), the rest are reported with their sums.
- **Entities under a UAT** (schools, hospitals seated there): "of which the town hall" and "all public entities seated
  in the UAT" are two indicators, never one.

## Consequences
- Public money is readable per UAT per year without pretending to be budget execution; per inhabitant comes from the
  browser view (ADR-0030), with small-commune noise noted.
- The matcher is the one place to fix a spelling; its tests use real names from each source.
- Party alignment views (Research 07 Q1–Q11) stay questions and need ADR-0048's rules; none is built in wave 15.
