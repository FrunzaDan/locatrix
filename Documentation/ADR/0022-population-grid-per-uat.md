# ADR-0022: Census population grid per municipality (EPSG:3035 in .NET, cells shared by area)

**Status:** Accepted (2026-12-03)

## Context
Eurostat publishes INS's 2021 census as 1 km² grid cells (CC BY 4.0) in ETRS89-LAEA (EPSG:3035). The census already
gives population per UAT; the grid adds where people live inside it. 18,395 of 71,167 inhabited cells cross a UAT
border.

## Decision
- `Laea3035` implements EPSG method 9820 on GRS 1980; a test checks the IOGP Guidance Note 7-2 example (50°N 5°E →
  3,962,799.45 m E, 2,999,718.85 m N). No new dependency.
- A border cell shares its residents among UATs by area, normalised to its area inside Romania.
- Measures: inhabited area, population-weighted density, residents in cells ≥ 300 and ≥ 1,500 inhabitants
  (Implementing Regulation (EU) 2019/1130, Annex 1; cell thresholds only, not clusters). Grid population per UAT is
  not published.
- Map layer `ro-population-grid`: the cells as tiles (zoom 6–10), five neutral density classes via the optional style
  field `ordered: true` (not better or worse).
- Source: GISCO's per-country INSPIRE CSV (13 MB, sums to the census total 19,053,815) rather than the 566 MB European
  release, whose shared border cells add both countries. Values equal release V3 (checked 2026-12-03).

## Consequences
+ Grid residents per UAT were within 2 % of the census for the UATs checked; an independent recomputation matched
  within 0.1 for five UATs.
− Sharing by area assumes even spread within a cell; density is per km² of cell, not of land (notes say so).
