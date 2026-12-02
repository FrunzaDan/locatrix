# ADR-0011: Municipality (UAT) boundaries from the ANCPI feature service

**Status:** Accepted (2026-12-02). Fills in the "UAT polygons" line of ADR-0004.

## Context
God's Eye phase B needs one polygon per UAT, joined by SIRUTA. ANCPI publishes the UATs as an ArcGIS
FeatureServer (`AUAdministrativeUnitRomania`, layer 1, CC BY 4.0, linked from data.gov.ro). It holds 3,186
polygons with the SIRUTA code in `nationalCode`, including the 6 Bucharest sectors, which our geography treats
as one UAT. The full-resolution download is slow (about 30 KB per polygon, minutes per 2,000 polygons). The
service can simplify on the server, but it simplifies each polygon on its own, so neighbours stop sharing an
exact border.

## Options
1. Server-side simplification (`maxAllowableOffset`): small and fast, but leaves slivers and gaps between UATs.
2. Full resolution, simplified in the pipeline as a coverage (NetTopologySuite `CoverageSimplifier`, already
   used for counties), published as one static GeoJSON per level.
3. Vector tiles (PMTiles): best at street level, but needs new tooling and an ADR of its own (phase D).

## Decision
Option 2. `UatBoundaryBuilder` pages through the service at full resolution (cached in `data/raw/ancpi`),
repairs invalid polygons (`GeometryFixer`), merges polygons that map to the same UAT (`CoverageUnion`),
validates the coverage, simplifies it at 0.001° (about 100 m) and writes 4 decimals. More than 1 % of UATs
without a polygon fails the step; repairs, merges and coverage mismatches are reported in the build report.
The catalog lists the file under `boundaries.lau` with `boundarySources.lau = "ancpi-uat"`. The web app loads
it only when the user zooms in to level 8 or selects a UAT.

## Consequences
+ Shared borders stay shared; attribution comes from the catalog; no new dependency.
+ A first download takes several minutes; later builds use the raw cache (`--refresh` re-downloads).
− The file is 7.3 MB (1.9 MB gzipped). Acceptable as a lazy load; vector tiles remain the phase D answer.
− 29 source polygons are invalid and 12 do not match their neighbours exactly. They are repaired or reported,
  never dropped.
