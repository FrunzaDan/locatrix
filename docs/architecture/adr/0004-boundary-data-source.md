# ADR-0004: Boundary data source

**Status:** Accepted (2026-12-02)

## Context
The product is intended to be a commercial SaaS. Verified licences: GISCO NUTS/LAU boundaries are granted
"on condition that the data will not be used for commercial purposes" (© EuroGeographics). HDX COD-AB
Romania (source ANCPI) is CC BY-IGO. ANCPI's own UAT release on data.gov.ro is CC BY 4.0. geoBoundaries
ADM2 is CC BY 4.0 but has names only (no codes).

## Decision
- County polygons: HDX COD-AB `rou_admin2` (ANCPI), matched to SIRUTA/NUTS by normalized name, simplified
  in the pipeline.
- UAT polygons (Milestone 2): ANCPI UAT release (data.gov.ro, CC BY 4.0) or the ANCPI INSPIRE service.
- GISCO: development/QA reference only, never published.

## Consequences
+ Commercially compatible, with attribution "ANCPI via OCHA HDX, CC BY-IGO" shown on the map.
− County polygons are valid as of 2022-04-27 (county borders are stable; acceptable).
− Name-based join for counties (42 entities, fully verified at build time: any mismatch fails the build).
