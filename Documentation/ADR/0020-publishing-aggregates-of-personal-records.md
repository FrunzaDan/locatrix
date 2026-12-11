# ADR-0020: Publishing aggregates of personal records

**Status:** Accepted (owner, 2026-12-03: totals per UAT and county only; a value from fewer than 10 candidates is
withheld and reported; county and national totals count every candidate). First used by `ro-national-evaluation` and
`ro-baccalaureate` (`ExamResultsBuilder`).

## Context
The Ministry of Education publishes Evaluarea Națională and Bacalaureat results on data.gov.ro (CC BY 4.0;
OGL-ROU-1.0 for several 2014–2019 packages) as one row per candidate: pseudonymised code, sex, urban/rural, school
SIIIR code, grades, status. Pseudonymised is not anonymous: a small commune may have a handful of candidates.
Republishing records, aggregates without a threshold, and county-only aggregates were rejected.

## Decision
- **Totals only**: counts per UAT, county and country and rates/means from them. No candidate codes, per-school rows or
  breakdowns by sex or area. Parsers reduce records to tallies per school as they read.
- **Threshold 10**: a value is withheld when its group has fewer than 10 candidates (enrolled for enrolled/present
  counts; present for pass count, pass rate, share ≥ 5, mean), at every level.
- **Secondary suppression** (owner confirmed 2026-12-03): where a county has exactly one hidden group for a base, its
  published UAT with the smallest group is withheld too (and its present-base results when the base is enrolled).
- Withheld values show as "no data"; the build report counts them per year and level (`privacy.withheld`).
- **Schools in no UAT** are placed in their county by the first two SIIIR digits (= SIRUTA county code; observed in
  every network 2013-2014 to 2025-2026, 239,786 entries, 0 exceptions, not documented by the Ministry, re-checked
  every build). Info `exam.county_only`; no usable code → `geo.unmatched`.
- Every year (2014–2026) and both Bacalaureat sessions (separate indicators, never added).

## Consequences
- ~15–20 % of UATs lack an Evaluarea Națională value in a year (2026: 562 of 3,113 for counts), ~13–15 % for the
  Bacalaureat; rural communes are affected. UAT values do not add up to the county value (stated in notes).
- Any future personal-record source (health, benefits) follows the same rule: totals, minimum 10, secondary
  suppression, withheld counts reported. A new breakdown must reapply both. Changing `MinCandidates` needs an amendment.
