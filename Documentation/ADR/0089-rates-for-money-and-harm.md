# ADR-0089: Rates for public money, harm and the mayor's continuity

**Status:** Proposed (analytics wave, 2026-12-11).

## Context
About a hundred published datasets are counts or lei only (SEAP contracts, PNDL and Saligny payments, PNRR, EU
projects, road accidents, emergency interventions, deaths by cause, timber harvested, fire detections). Counts follow
size, so links, Gaps, Clusters and Stand-outs skip them, and the sharpest public questions ("who got paid?", "where is
logging heaviest for its forest?") cannot be asked.

## Decision
- Derived datasets (ADR-0012 ratios, spec files) with the catalog's population or area `concept` (ADR-0057) as
  denominators: money per inhabitant (SEAP, PNDL and Saligny allocations and payments, PNRR payments, EU funds),
  share of the allocation paid (payments to date ÷ allocation, both the same programme), road accidents and
  emergency interventions per 100,000, deaths by cause per 100,000 (crude; the note says not age-standardised), timber
  harvested per 1,000 ha of forest, fire detections per 100 km².
- `ro-mayor-continuity`: per municipality and local election 2016, 2020, 2024, whether the mayor's party is the same
  as at the previous election (same party, other party, independent both times, other), categorical and `civic`, from
  the published mayor-party dataset. Party names follow `AepMayorPartyBuilder.ShownParty`.
- Each new dataset gets examples (correlation, Groups, Gaps) that ask and point, checked on the published data.
- Civic × money is allowed (it is not justice or identity); justice × civic and justice × identity stay forbidden.

## As built (analytics wave, 2026-12-11)
- Seven derived datasets: `ro-public-money-per-inhabitant` (12 ratios), `ro-programme-paid-share` (Saligny paid in the
  year ÷ allocation; no PNDL share: payments are not split between PNDL I and II), `ro-safety-rates`,
  `ro-deaths-by-cause-per-100k` (15 causes, crude), `ro-timber-per-forest-area`, `ro-fire-detections-per-100km2`,
  `ro-mayor-continuity` (`AepMayorContinuityBuilder`, from the published mayor-party data). New ratio period rule
  `year-of-month` ("2025-08" → population of 2025). No `direction` on any rate. The paid share can pass 100 % (119 of
  6,929 UAT values), as the note says.
