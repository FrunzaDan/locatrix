# ADR-0017: Read the IGSU natural risk zones (Esri FileGDB) with a minimal .NET reader

**Status:** Accepted (owner, 2026-12-02). Accepted before it was written; the evaluation below still states the trade-offs.
God's Eye phase D; builds on ADR-0002 (.NET only), ADR-0013 (overlays) and ADR-0016 (vector tiles).

## Context
IGSU publishes the natural risk zones on data.gov.ro (`zone-de-risc-natural`, CC BY 4.0, verified) as one Esri File
Geodatabase: `NZ.gdb.zip`, 966,481,770 bytes, resource modified 2025-03-25, package 2026-11-27. It is the only
format offered; none of IGSU's other data.gov.ro packages is spatial (verified 2026-12-02). Nothing in the pipeline reads
FileGDB. The file was downloaded and read with a throwaway managed probe on 2026-12-02 (Research/05 §4.3); what matters here:
- FileGDB v10, uncompressed tables with 32-bit object ids, UTF-8 strings, all geometry ETRS89 (EPSG:4258), extent
  20.3–29.7° E, 43.6–48.3° N. 345 catalogue entries, almost all empty INSPIRE tables; three hold data:
  `nzHazardAreaS` (1,790,977 polygons, 127,994,079 vertices, 1.4 GB), `nzHazardAreaS_moi` (intensity, one row per
  hazard area, joined `IFCID` → `RID`, 490 MB) and `nzRiskZoneS` (20,526 polygons, 177 MB).
- Hazard type is an `int16` coded-value domain (`dNaturalHazardCategoryValue`, the INSPIRE hazard categories) stored in
  `GDB_Items`, not in the table. The class (1–5, or low/medium/high for floods) is in the intensity table; return
  period and probability are constant per hazard type. No SIRUTA code anywhere: joins to UATs must be spatial.
- 1,781,061 of the polygons are flood areas (10-year return period). Volume is the hard part, not the format.

Constraints: .NET only (ADR-0002); no native tool on build machines (the reason ADR-0016 rejected tippecanoe);
every dependency's licence checked; the raw cache keeps the file exactly as published, so a build is reproducible.

## Options
1. **GDAL through MaxRev.Gdal.Core** (bindings MIT, GDAL MIT; OpenFileGDB driver built in, read on all platforms).
   Mature and complete (curves, compressed tables, domains), and it would also read the ANM NetCDF grids. But each
   platform pulls a native runtime package: 44 MB (macOS arm64), 49 MB (macOS x64), 54–58 MB (Linux arm64/x64),
   45 MB (Windows x64, the only Windows target), version 3.13.3.653. Its vcpkg manifest lists 36 native libraries
   (curl, hdf5, netcdf-c, libmysql, poppler, arrow…), each with its own licence. GDAL's licence page warns that a
   binary "can be subject to less permissive licensing terms than MIT", and Poppler's README says it "is licensed under
   the GPL, not the LGPL" (whether the macOS/Linux runtimes ship it, and the other libraries' licences: *to confirm*).
   The pipeline is not distributed, so GPL would bite only if it were; still a review we would own. It also brings
   native code into the build, which ADR-0016 avoided.
2. **A pure .NET NuGet reader.** `FileGDB.Core` 0.1.1 (MIT, no dependencies, net6.0, read-only, about 1,800 downloads,
   one maintainer, last commit 2026-09-14) returns geometry as Esri shape buffers. `IRI.Maptor.Core.FileGdb` 4.0.1 (MIT,
   published 2026-12-01, 443 downloads) pulls two more Maptor packages. Small and readable, but young, with little use,
   and we would still convert their geometry to NetTopologySuite.
3. **Our own minimal reader**, written from the reverse-engineered FileGDB specification maintained by the author of
   GDAL's OpenFileGDB driver (github.com/rouault/dump_gdbtable/wiki/FGDB-Spec; unofficial; the document is CC BY-SA 3.0 and says code
   derived from it may be licensed as its author sees fit; we write our own code from the description and copy none). The probe (about 450 lines) read every table of this file: all 1.79 M
   polygons decoded, all 2,733,311 rings closed, no vertex outside its feature's box, row counts equal the table
   headers, the intensity join matches 1:1, and the text fields read as sensible Romanian. A 1.4 GB table took about
   5 s from a warm disk cache.
4. **Convert once outside the pipeline** (`ogr2ogr` to GeoPackage, then the SQLite reader we already use). Least code,
   but the pipeline would no longer read the cited file: the conversion needs a native GDAL by hand on every update,
   and its output would need its own hosting and provenance.
5. **Ask IGSU or data.gov.ro for GeoPackage, GeoJSON or a WFS.** No IGSU download service was found (*to confirm*;
   the national INSPIRE portal was not searched). Worth asking, but it can't be planned around.

## Decision
Option 3, kept small, with option 5 in parallel (a request to IGSU for an open format; we switch if they publish one).
- `Locatrix.BusinessLogic/Sources/FileGdb/` (no new NuGet): `GdbTable` reads the header, field descriptions,
  `.gdbtablx` offsets and rows of int16/int32/int64/float64/string/datetime/GUID/XML/binary fields and polygon
  geometry (types 5/15/19/25: varint deltas, rings, holes by orientation) into NetTopologySuite polygons; `GdbCatalog`
  reads `GDB_SystemCatalog` and the coded-value domains in `GDB_Items`.
- Read straight from the cached zip: load the small `.gdbtablx` entries, then stream each `.gdbtable` entry forward in
  offset order (zip entries are not seekable). No 2.1 GB extraction.
- Fail loudly on anything outside that scope: compressed tables (CDF/SDC), 64-bit object ids (table version 4),
  curves, Z/M, unknown field types, a row count different from the header, or an unknown domain code. Each becomes an
  `IssueLog` error and the risk layers stay stale (no partial publish).
- Tests: the small real system tables of this file (`a00000001`, `a00000004`, about 3 MB, CC BY 4.0) as a fixture for
  the catalogue, domains, strings, GUIDs and the `GDB_Items` polygons; plus hand-encoded geometry blobs from the
  specification's examples. Cross-checked once against `FileGDB.Core` (MIT) on the full file: counts, domain labels and
  a sample of rings must match.
- `RawStore` gets a streaming download (to a temporary file, hashed while written) before this source is added: it
  reads every response into one byte array today, which is wasteful at 966 MB.

## Consequences
+ No native code and no new package. The reader covers only what IGSU's file uses, so it is a few hundred lines.
+ The raw cache keeps IGSU's exact file and its SHA-256, as for every other source.
− We own a second format reader (after PMTiles in ADR-0016). An Esri change, for example 64-bit ids or compressed
  tables, breaks it loudly; then options 1 or 2 come back.
− NetCDF (ANM daily grids) is not solved by this; it needs its own decision (GDAL would have covered both).
− Flood areas hold 128 M vertices in 1.78 M polygons: tiling them needs streaming or partitioning in the tiler
  (ADR-0016's tiler holds a layer in memory), and that is the larger part of the work.
− The content is from 2016–2017 (RORISK) and uneven (Research/05 §4.3): the earthquake layer has 3 polygons, the
  risk-zone levels are all 0 or a sentinel value for 6 of 7 hazards, and the forest-fire validity ended on 2026-10-21. What to
  publish is decided per layer when it is built, and gaps go to the build report.

## Amendment (2026-12-02): as built (floods only)
- Reader: `Sources/FileGdb/` (about 960 lines), exactly the scope above plus coded domains with text codes. Z/M is
  taken from the layer flags (the geometry field's spatial reference declares Z/M ranges the shapes do not use).
  Tests: a 12 KB fixture cut from the real file (8 hazard rows, 8 intensity rows, the system tables) plus patched
  copies for each refusal. `RawStore` now streams every download to `<file>.part`, hashed while written.
- Published: the flood areas only (`ro-flood-zones` overlay, `ro-flood-zone-share` dataset). Every other hazard and
  `nzRiskZoneS` is listed in the build report with its reason (`source.excluded`). A flood area without a depth class,
  or a return period other than 10 years, fails the step.
- Tiling (`Overlays/FloodZones/`): pass 1 counts points per zoom-8 cell and keeps every area simplified for zooms 0–7;
  then bands of zoom-8 cells (≤ 8 M source points) are read one pass each (22 passes, about 10 s of inflating each).
  A tile holds one multipolygon per depth class (the classes are a partition: nothing to union). Rings are
  Douglas–Peucker'd by one tile unit and clipped with Sutherland–Hodgman (both fast). Both, and rounding to whole
  units, can leave invalid rings that the map's triangulation (earcut) fills wrongly: 7,258 of 543,141 tile polygons
  without repair. So a piece that is invalid is repaired (`GeometryFixer`, then snap-rounding to the unit grid);
  afterwards earcut draws 1 of 841,785 tile polygons off by more than 2 % (69 square units).
- Max zoom 9: one unit is about 13 m on the ground; the archive is 9.4 MB, 156 tiles (zoom 10: about 22 MB, zoom 11:
  about 47 MB, measured before the repair). Areas narrower than 13 m are 58 % of the polygons but 0.3 % of the flood
  area; they are not drawn. The UAT shares do not depend on the tiles.
- UAT shares: each flood polygon is cut by each UAT at full resolution and the pieces summed, after checking per UAT
  that no boundaries cross and no piece lies inside another; where the check fails the pieces are unioned first.
- Memory: a band keeps its areas as packed doubles; four UATs are measured at a time; garbage is collected between
  bands. One run takes about 11–12 min (8 cores) and serves both artifacts in a full build. Working set 1–2 GB at band
  ends; peak RSS 3.3 GB uncapped (lazy GC), 2.8 GB with `DOTNET_GCHeapHardLimit=0xC0000000` at the same speed. Amendment 2026-12-03 (owner): the CLI sets this 3 GiB
  cap for every run (`Locatrix.Cli.csproj`), after an uncapped share run under load reached a 15.8 GB managed heap; build
  both flood artifacts in one run with `--only ro-flood-zones,ro-flood-zone-share`.
- Contract: `OverlayCategory.severity` (1–3, all or none) marks ranked classes; the app draws them on the "worse"
  ramp with a warning icon. `OverlayBuildOutput` may carry its own `Archive` and `FeatureCount` (the GeoJSON then
  holds three generalised outlines, not 1.78 M areas).
