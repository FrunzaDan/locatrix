# ADR-0011: Municipality (UAT) boundaries from the ANCPI feature service

**Status:** Accepted (2026-12-02). Fills in the UAT line of ADR-0004.

## Context
ANCPI publishes the UATs as an ArcGIS FeatureServer (`AUAdministrativeUnitRomania`, layer 1, CC BY 4.0, linked from
data.gov.ro): 3,186 polygons with the SIRUTA code in `nationalCode`, including the 6 Bucharest sectors (one UAT for
us). Full resolution is slow (~30 KB per polygon). Server-side simplification (`maxAllowableOffset`) simplifies each
polygon alone, leaving slivers and gaps between neighbours.

## Decision
Download at full resolution (cached in `data/raw`), repair invalid polygons (`GeometryFixer`), merge polygons of one
UAT (`CoverageUnion`), validate and simplify the whole coverage at 0.001° (~100 m, NTS `CoverageSimplifier`), write 4
decimals. More than 1 % of UATs without a polygon fails the step; repairs, merges and mismatches are reported. The
catalog lists it under `boundaries.lau` with `boundarySources.lau = "ancpi-uat"`.

## Consequences
+ Shared borders stay shared; no new dependency.
− 29 source polygons are invalid and 12 do not match their neighbours exactly: repaired or reported, never dropped.
− The GeoJSON is 7.3 MB (1.9 MB gzipped); the map draws vector tiles instead (ADR-0016 amendment).
