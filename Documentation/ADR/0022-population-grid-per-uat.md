# ADR-0022: Census population grid per municipality (EPSG:3035 in .NET, cells shared by area)

**Status:** Accepted (2026-12-03; methodological, within the owner's "GISCO population grid per UAT" task)

## Context
Eurostat publishes INS's 2021 census as 1 km² grid cells (CC BY 4.0, Research/05 §4.4). The census already gives
population per UAT (`ro-census-2021-uat`), so summing cells per UAT would only repeat it, less precisely. What the
grid adds is where people live inside a UAT. The cells are in ETRS89-LAEA (EPSG:3035); the UAT polygons are
WGS 84. 18,395 of the 71,167 inhabited cells cross a UAT border.

## Options
1. Projection: a library (ProjNet, LGPL/MIT mix to check) or the IOGP Guidance Note 7-2 formulas in a small class.
2. A cell crossing UAT borders: (a) to the UAT holding its centre, (b) shared by area, (c) left out.
3. Measures: grid population per UAT; inhabited area; population-weighted density; residents in cells above the
   density thresholds of the EU's grid typology; the official degree of urbanisation (clusters).

## Decision
- `Laea3035` implements EPSG method 9820 (forward and inverse) on GRS 1980; a test checks the IOGP worked example
  (50°N 5°E → 3,962,799.45 m E, 2,999,718.85 m N). No new dependency.
- UAT polygons are projected to EPSG:3035 and cut by the exact 1 km squares (true km²). A cell shares its residents
  among the UATs it touches in proportion to its area in each (2b), normalised to the cell's area inside Romania, so
  a border cell gives all its (Romanian) residents to Romanian UATs. Centre assignment (2a) moves whole cells: wrong
  by up to a whole cell for small UATs.
- Measures: inhabited area (km², % of area), population-weighted density, residents in cells of ≥ 300 and
  ≥ 1,500 inhabitants (thresholds of Implementing Regulation (EU) 2019/1130, Annex 1). Only the cell thresholds are
  applied, not the clusters' contiguity, gap filling or minimum populations, and the descriptions say so. Grid
  population per UAT is not published (the census has it).
- Map layer `ro-population-grid` (same day, owner: "do the grid map layer too"): the 71,167 inhabited cells as
  vector tiles, zoom 6–10 (5.3 MB), as exact squares projected back with `Laea3035.Inverse`, coloured by five density
  classes (1–49, 50–299, 300–1,499, 1,500–4,999, 5,000+ per km²; 300 and 1,500 are the EU thresholds). The classes
  are neither better nor worse (ADR-0015 applies to rated values only): a new optional overlay style field
  `ordered: true` draws them light → dark on one neutral hue, as a solid layer (75 % opacity, no outlines, no
  antialiasing seams). The GeoJSON download is an overview, one merged outline per class (3.9 MB), as for the flood
  zones; the cells' values are in Eurostat's file. Attribution: "… CC BY 4.0; processed by Locatrix".
- Source: GISCO's per-country INSPIRE CSV (13 MB, Romania's own figures in cells shared with Bulgaria and Hungary,
  summing to the census total 19,053,815) instead of the 566 MB European release, whose shared cells add both
  countries. Its population values equal release V3's (checked 2026-12-03); V3 only corrected land surfaces, unused.

## Consequences
+ The residents a UAT receives from the grid were within 2 % of INS's census count for the UATs checked (Alba Iulia
  +0.1 %, Cluj-Napoca +1.9 %, Aiud +1.5 %, Bucharest −0.2 %, Pietroasa +0.4 %), which supports the area rule.
+ An independent recomputation (own projection, polygon clipping of the published boundaries) matched the published
  values within 0.1 for five UATs.
− Sharing by area assumes residents are spread evenly in a cell; the notes say so.
− Density is per km² of cell, not of land (the land surface is not used), so coastal and border cells read lower.
+ `ordered` is an optional, additive catalog field: older readers draw the classes as plain categories.
