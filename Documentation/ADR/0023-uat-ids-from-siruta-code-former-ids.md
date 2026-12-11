# ADR-0023: UAT ids built from the SIRUTA code; former ids kept as aliases

**Status:** Accepted (2026-12-03)

## Context
The loader copied SIRUTA's `LAU` column as the UAT id. In the 2026-S1 edition (`siruta_s1_2026.csv`) it is malformed
for 3 of 3,181 UATs: 16365 Dârmănești `RO__16365`, 93370 Dor Mărunt `RO93370`, 104635 Plătărești `RO104635`. Those ids
were in every artifact and in shared links. A separate aliases file was rejected.

## Decision
- A UAT's id and `codes.lau` are built from its SIRUTA code. A differing `LAU` column is reported every build (info
  `geo.lau_code`).
- `formerIds` (optional) on `GeoEntity`: ids published before, kept in code (`SirutaRegister.FormerUatIds`).
- The geography loader checks every id (own code, no former id reused); a break is `geo.id_malformed` and stops the
  build.
- The web app maps a former id to the current one (`GeographyStore.currentId`) in links and rewrites the URL. Data
  files never use former ids.

## Consequences
+ Links shared before 2026-12-03 keep opening their place; no `schemaVersion` bump.
− A future id change (merge, split) must add the old id to `formerIds` the same way.
