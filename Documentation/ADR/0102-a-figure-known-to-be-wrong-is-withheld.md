# 0102: A figure known to be wrong is withheld, not published with a warning

- Status: Accepted (owner, 2026-12-22, the 1 km limit of point 2 too)
- Date: 2026-12-22
- Amends ADR-0034 (entries nobody builds stay), ADR-0036 (distance to care) and ADR-0055 (declared checks: impossible budget totals were published and warned)

## Context

Some published figures were known to be wrong, with the reason only in a note or in the build report. A visitor sees the
number, not the report.

- **Distance to a pharmacy** (OpenStreetMap). INS counts a pharmacy or pharmacy point in 1,835 municipalities where the
  map has none, and 1,246 others border one of them: only 100 of 3,181 are clear of the problem.
- **Distance to a hospital.** INS counts hospitals in 264 municipalities; the map has none in 46 of them.
- **Local-budget totals** printed smaller than the sum of their own lines, such as total revenue 0 in Tălmaciu.
- **Share of the Anghel Saligny allocation paid.** The only allocation list is of November 2022. 334 municipalities were
  paid more than 105 % of it, so the figure was not a share of what they were allocated.

## Decision

1. **Pharmacy distances are not published.** The INS counts of pharmacies stay. They can return when the map holds most
   pharmacies INS counts.
2. **A hospital distance is published only where it can be at most 1 km too long.** A country's official count
   (`IFacilityRegister`) names the municipalities with a hospital; for those the map lacks, the hospital may stand
   anywhere inside, so the nearest edge gives the shortest distance possible. A place whose mean could be more than 1 km
   above that has no value. The same rule holds for counties and the country. Nothing is assumed about where a missing
   hospital is, and no corrected distance is published.
3. **A total more than 1 % below the sum of its own lines is not published.** For expenditure it must be below both sums
   (titles and chapters). The lines are published.
4. **The paid share is withdrawn** with its two Groups examples. Payments and allocations stay, apart. An entry whose
   builder is gone stays published (ADR-0034), so a withdrawal is named: `ICountryPack.WithdrawnIds`. A withdrawn id
   leaves the catalog, its files are deleted, and the changelog keeps its removal.
5. **Everything withheld is named in the build report** (`osm.distance_withheld`, `value.total_withheld`), and the
   dataset's notes say why a place has no value.

## Consequences

- Places without a value drop out of ranks, links and examples that use it, instead of standing at their extremes.
- Ratios of a withheld total have no value either.
- Hospitals added to OpenStreetMap bring distances back by themselves at the next refresh of the extract.
- INS counts health centres with beds and prison hospitals as hospitals, so a few places are withheld that need not be.
