# ADR 0143: Flood zones by likelihood, a second layer

- Status: Accepted (owner, 2026-12-29: "add the newer flood zones as a second layer"); the details below are assumed
- Builds on: ADR-0015 (severity classes), ADR-0016 (tiles), ADR-0017 (IGSU's flood zones), ADR-0141 (incomplete lists)

## Context

IGSU's flood zones expire on 2027-02-24. ANAR's flood hazard areas, loaded on 2026-05-15, are not the same map ([Research 17](../Research/17-inspire-geoportal.md) §4): almost nothing in the
Danube Delta, more around Galați, no water depth, but three likelihoods. ANAR covers only the stretches it chose as having a significant flood risk, and allows non-commercial use only.

## Decision

1. **A second layer, `ro-flood-likelihood`**, beside `ro-flood-zones`. Neither replaces the other. Each says in its notes that they disagree. No dataset: a share of area from a map of chosen stretches would
   read as "little flood risk" where nothing was mapped.
2. **Coloured by the most likely flood that reaches the ground** (about once in 10, 100, 1,000 years), as `severity`: the Floods Directive (2007/60/EC, Article 6(3)) ranks them as high, medium and low
   probability. Ground is shown once: the most likely flood takes it, then the first cause (river, flash, rain, sea, between rivers).
3. **Read from ANAR's map service**, shapes simplified by the server to about 10 m, 20 areas per request. The whole file is 4.9 GB. Shapes the server can never give (7 of 1,902, all rain floods in cities) are named
   in the notes with their places, and in the build report; more than 0.5 % of them fail the step. Specks under 1,000 m² are not read: 97 % of the rings, 0.25 % of the area. Tiles go to zoom 9, as IGSU's.
   The ground is shared out inside each map tile, not for the whole country at once, which took over ten minutes and failed on shapes that almost touch.
4. **The climate change scenario of the 1 % flood is left out.** The source mixes it in under another hazard's label; joined with today's it would overstate the 1 in 100 flood. An area with any other
   label fails the step.
5. **Terms recorded word for word** in `anar-flood-zones.source.json`: `not-allowed` for commercial use, and the sentence every map must carry is the attribution.
6. **Not in the "Water and floods" set**: two flood maps on top of each other cannot be read.

## Consequences

- The first source of Clar that forbids commercial use: the layer goes if Clar becomes commercial, or ANAR agrees in writing.
- When IGSU's zones expire, the likelihood layer stays and the depth layer is marked as expired. Whether to drop the older one is open.
