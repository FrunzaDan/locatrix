# ADR 0105: Distances between places start where people live

- Status: accepted (owner, 2026-12-23)
- Builds on: ADR-0070 (additive members), ADR-0080 (Find places), ADR-0075 (analyst questions)

## Context

"Close to where I work" and God's Eye's "nearest" measured from the middle of the box around a place's boundary. A place's
land can reach far from its houses: Sibiu's middle is about 7.5 km from the city, so Șelimbăr, next to it, read 10.9 km.

## Decision

1. **A locality's centre is the inhabited square kilometre with the shortest average distance to all its residents**, from the
   census population grid (Eurostat/GISCO, 1 km, already a source; CC BY 4.0). The point is the middle of that cell, or a
   point of the cell inside the place when the middle lies across the border.
2. **A place without an inhabited cell** gets a point inside its area, and the build report names it. Today there is none.
3. **Its own file**, `geo/<CC>/centres.json` (step `place-centres`), named in the catalog with its level and sources. The boxes
   file is read by every place page; this one (95 KB, 32 KB compressed) loads only when a distance is asked for.
4. **One function in the web app**, `levelCentres`: where people live at the level that publishes it, the middle of the area
   at the others (counties, regions), the middle of the box with an older bundle. The page says which one it used and names the
   source. A file that fails is an error on the page, never another rule in silence.

## Why this point

Compared with the town's node in OpenStreetMap, over the places with a node of the same name (km: median, 90th percentile, max):

| Rule | Median | 90 % | Max |
| --- | --- | --- | --- |
| Middle of the box (before) | 2.1 | 5.2 | 18.8 |
| Mean position of the residents | 1.0 | 2.5 | 8.8 |
| Densest cell | 0.7 | 4.0 | 38.7 |
| Densest 3 × 3 cells | 0.5 | 3.2 | 12.6 |
| **Chosen: closest to all residents** | **0.7** | **2.3** | **6.9** |

The mean position often falls in an empty field (in 595 of 3,181 places). The densest cell is a block of flats, 6 km from the
middle of Bucharest and 2.7 km from that of Cluj-Napoca. The chosen cell is always inhabited and has the smallest large errors.

## Consequences

- Sibiu to Șelimbăr: 10.9 → 2.2 km. Within 25 km of Sibiu: 23 → 25 localities (2 out, 4 in). A saved search around a place can
  therefore list other places than before.
- A commune of several villages is measured from the village closest to all of them, which need not be the one with the town
  hall. Distances stay straight lines: a hill or a river between two places does not count.
- The centres change with a new grid (the next census), not from year to year.
