# ADR-0017: Read the IGSU natural risk zones (Esri FileGDB) with a minimal .NET reader

**Status:** Accepted (owner, 2026-12-02). Builds on ADR-0002, ADR-0013, ADR-0016.

## Context
IGSU publishes the natural risk zones on data.gov.ro (`zone-de-risc-natural`, CC BY 4.0, verified) only as one Esri
File Geodatabase: `NZ.gdb.zip`, 966,481,770 bytes, resource modified 2025-03-25. FileGDB v10, uncompressed tables,
32-bit object ids, ETRS89 (EPSG:4258). Three tables hold data: `nzHazardAreaS` (1,790,977 polygons, 127,994,079
vertices; 1,781,061 are 10-year flood areas), `nzHazardAreaS_moi` (intensity, joined `IFCID` → `RID`) and
`nzRiskZoneS` (20,526 polygons). Hazard type is a coded-value domain in `GDB_Items`. No SIRUTA code: joins are
spatial. Content is from 2016–2017 (RORISK) and uneven (Research/05 §4.3).

## Options
1. GDAL via MaxRev.Gdal.Core (bindings and GDAL MIT): native runtime of 44–58 MB per platform with 36 native
   libraries; GDAL warns binaries "can be subject to less permissive licensing terms than MIT"; Poppler is GPL.
2. A pure .NET NuGet reader: `FileGDB.Core` 0.1.1 (MIT, young, one maintainer) or `IRI.Maptor.Core.FileGdb` 4.0.1.
3. **Our own minimal reader** from the reverse-engineered spec (github.com/rouault/dump_gdbtable/wiki/FGDB-Spec;
   CC BY-SA 3.0, code derived may be licensed freely; none copied). A probe read every table correctly.
4. Convert once with `ogr2ogr`: the pipeline would no longer read the cited file.
5. Ask IGSU for an open format.

## Decision
Option 3, with option 5 in parallel. `Sources/FileGdb/` (`GdbTable`, `GdbCatalog`) reads the fields and polygon
geometry it needs into NetTopologySuite, straight from the cached zip (no extraction). Anything outside that scope
(compressed tables, 64-bit ids, curves, unknown types or domain codes, row count mismatch) is an error and the layers
stay stale. Tests use a small fixture cut from the real file; cross-checked once against `FileGDB.Core`. `RawStore`
streams downloads to disk.

## Consequences
+ No native code, no new package; the raw cache keeps IGSU's exact file and SHA-256.
− A second owned format reader; an Esri format change breaks it loudly (options 1 or 2 come back).
− NetCDF needs its own decision (ADR-0068).

## Amendments
- **2026-12-02, as built (floods only).** Reader ~960 lines. Only the flood areas are published (`ro-flood-zones`,
  `ro-flood-zone-share`); every other hazard and `nzRiskZoneS` is reported `source.excluded`. Tiles to zoom 9 (one unit
  ~13 m; 9.4 MB); areas narrower than 13 m are 58 % of polygons but 0.3 % of flood area and are not drawn; invalid tile
  rings are repaired. UAT shares cut each flood polygon by each UAT at full resolution. `OverlayCategory.severity` (1–3)
  marks ranked classes.
- **2026-12-03 (owner).** The CLI caps the heap at 3 GiB (`DOTNET_GCHeapHardLimit`) after an uncapped run reached
  15.8 GB; the flood analysis is cached on disk since ADR-0038.
