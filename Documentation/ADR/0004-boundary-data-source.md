# ADR-0004: Boundary data source

**Status:** Accepted (2026-12-02)

## Context
Verified licences: GISCO NUTS/LAU boundaries are granted "on condition that the data will not be used for
commercial purposes" (© EuroGeographics). HDX COD-AB Romania (source ANCPI) is CC BY-IGO. ANCPI's UAT release on
data.gov.ro is CC BY 4.0. geoBoundaries ADM2 is CC BY 4.0 but has names only (no codes).

## Decision
- County polygons: HDX COD-AB `rou_admin2` (ANCPI), matched to SIRUTA/NUTS by normalised name, simplified in the
  pipeline.
- UAT polygons: ANCPI (CC BY 4.0), see ADR-0011.
- GISCO: development/QA reference only, never published.

## Consequences
+ Commercially compatible; attribution "ANCPI via OCHA HDX, CC BY-IGO" on the map.
− County polygons are valid as of 2022-04-27 (county borders are stable).
− Counties join by name (42 entities; any mismatch fails the build).
