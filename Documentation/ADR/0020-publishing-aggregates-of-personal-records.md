# ADR-0020: Publishing aggregates of personal records

**Status:** Accepted (owner decision 2026-12-03: exam results are published as totals per UAT and county only; a
value from fewer than 10 candidates is withheld and reported; county and national totals count every candidate).
First used by `ro-national-evaluation` and `ro-baccalaureate` (`Datasets/ExamResultsBuilder`).

## Context
The Ministry of Education publishes the Evaluarea Națională and Bacalaureat results on data.gov.ro (CC BY 4.0;
OGL-ROU-1.0 for several 2014–2019 packages) as one row per candidate: a pseudonymised candidate code, sex, urban/rural, the SIIIR code of the school, every grade,
appeals and the final status. Pseudonymised is not anonymous: within a school, sex plus a few grades can single a
pupil out to classmates, teachers or parents, and a small commune often has one school with a handful of
candidates. Locatrix places candidates in a UAT through their school (school network → SIRUTA → UAT), so a UAT
value can be the result of two or three children. Our datasets are public, versioned and downloadable.

## Options
1. **Republish the records** (or per-school rows). Rejected: nothing in a map needs them, and it would spread the
   re-identification risk to a new place.
2. **Aggregates with no threshold.** Rejected: a UAT with 1–3 candidates would publish a child's grade.
3. **Aggregates with a minimum group size** (statistical disclosure control, as statistical offices do with
   frequency-table thresholds), with or without secondary suppression.
4. **Aggregates at county level only.** Safe but loses the municipality view that is the point of Locatrix.

## Decision
Option 3.
- **Only totals are published**: counts of candidates per UAT, county and country, and rates or means computed from
  those counts. Candidate codes, per-school rows and breakdowns by sex or urban/rural are never published. The
  parsers reduce the records to tallies per school as they read them; nothing per candidate leaves the parser.
  Test fixtures copy real rows with the candidate code replaced and sex/area blanked.
- **Threshold: 10 candidates.** A value is withheld when the group it is computed from has fewer than 10 candidates:
  the enrolled candidates for the enrolled and present counts, the present candidates for the pass count, the pass
  rate, the share of averages ≥ 5 and the mean. The rule applies at every level (in practice only UATs fall
  below it).
- **Secondary suppression is required, not optional.** Without it the under-10 rule does not hold: county and
  national values count every candidate, those of withheld UATs included (owner decision), so a county with exactly
  one hidden group gives that group's counts away by subtraction (county minus its published UATs) — the withheld
  value would be published in all but name. Therefore, where a county has exactly one hidden group for a base, the
  county's published UAT with the smallest group is withheld too, for every indicator on that base; when the base is
  the enrolled candidates, its results on the present base go as well, because its present count would follow from
  its pass count and pass rate. A hidden group is a withheld UAT, or the county's candidates counted in no UAT
  (schools placed by their SIIIR prefix, below) when they are 1–9. Owner confirmation 2026-12-03: keep it.
- **Where withheld values show**: the UAT simply has no value for that indicator and year (the map shows "no
  data", as for any gap); the dataset notes explain the rule. The build report lists, per year and level, how many
  values were withheld and how many of them are secondary (info, code `privacy.withheld`).
- **Candidates in no UAT.** A school missing from every school network (or whose locality is in no UAT) is placed in
  its county by the first two digits of its SIIIR code, which equal the SIRUTA county code — a rule observed in every
  network 2013-2014 to 2025-2026 (239,786 school entries, 0 exceptions), not documented by the Ministry, and
  re-checked on every build (any exception switches it off and is a warning). Those candidates count in the county
  and the country, not in a UAT (info `exam.county_only`, with school codes and counts). Only a school with no usable
  code is left for the national value alone (warning `geo.unmatched`).
- **Every year and session alike.** The rule applies to every year read (2014–2026) and to the Bacalaureat's two
  sessions, which are published as separate indicators and never added, so no candidate counts twice in one value.

## Consequences
- About 15–20 % of UATs have no Evaluarea Națională value in a year (e.g. 2026: 562 of 3,113 UATs with candidates
  withheld for the counts, 666 for the results; 1 secondary) and about 13–15 % for the Bacalaureat (2026: 65 of 504
  for the counts, 74 for the results, 13 and 17 of them secondary). The Bacalaureat's session 2, with fewer
  candidates, loses more (2025: 130 of 490 for the counts, 147 for the results). Rural communes are the ones affected.
- UAT values do not add up to the county value. This is stated in the notes; the county value is the reference.
- Residual risks, accepted: the national value minus the sum of counties equals the candidates with no county
  (since the SIIIR-prefix rule, 0 in every year read of both exams; a group without a place); values of consecutive
  years are separate cohorts; the two Bacalaureat sessions of a year partly share candidates but are separate totals. A dataset that adds a breakdown (sex, urban/rural) or a second geography must apply
  the threshold and the secondary suppression to every cell again.
- The same rule applies to any future source of personal records (health, social benefits): totals only, 10 as
  the minimum group, secondary suppression where a parent total is published, withheld counts in the build report.
- The threshold is a constant (`ExamResultsBuilder.MinCandidates`); changing it needs an amendment here.
