# ADR-0069: CORINE Land Cover shares per UAT

**Status:** Proposed (wave 20b, 2026-12-06; plan question 9 assumed: ADR only, no build, no package added in this wave).
Builds on ADR-0049 (large source files) and ADR-0017 (GDAL not taken).

## Context
- CORINE Land Cover (CLC), Copernicus Land Monitoring Service (CLMS), run by the European Environment Agency (EEA): land
  cover in 44 classes (3 levels: 5, 15, 44), minimum mapping unit 25 ha, for 1990, 2000, 2006, 2012 and 2018 (CLC2018
  DOI 10.2909/960998c1-1870-4e82-8051-6485205ebbac, Research 07), as a 100 m raster and as vector polygons. Whether CLC
  2024 is out is **not verified**.
- **Access not possible now:** https://land.copernicus.eu/en/products/corine-land-cover, `…/clc2018` and
  `…/en/data-policy` answered **503** "Temporary disruption to European Environment Agency online services" on
  2026-12-04 (Research 07) and again on 2026-12-06 (three pages, one request each); the EEA's map service
  (image.discomap.eea.europa.eu) and metadata catalogue (sdi.eea.europa.eu) answered the same page. Downloads on CLMS
  need a login (Research 07; not tried). File sizes are therefore **not measured**.
- **Licence:** the EEA legal notice (https://www.eea.europa.eu/en/legal-notice, 200 on 2026-12-06): "EEA materials are
  published under the CC-BY license" and "may be re-used without prior permission, free of charge, for commercial or
  non-commercial purposes, provided that the EEA is always acknowledged as the original source of the material and that
  the original meaning or message of the content is not distorted." The CLMS data policy page itself is **not read**
  (503); it must be quoted before a build.
- Size estimate (not measured): Romania is 238,397 km², so about 23.8 million 100 m cells, one byte each: about 24 MB
  uncompressed per epoch for a Romanian extract of the raster (the European file is much larger).

## Options
1. **Raster route, managed TIFF reader:** the 100 m GeoTIFF (EPSG:3035) read with `BitMiracle.LibTiff.NET` 2.4.660
   (licence **BSD-3-Clause**, text on bitmiracle.github.io read 2026-12-06; managed code, no NuGet dependencies), or a
   minimal GeoTIFF reader of our own (strips or tiles, none/LZW/Deflate, one band of bytes: a small format, like
   ADR-0017's reader). Cells are assigned to UATs once per boundary edition (cell centre in polygon, existing index,
   cached), then counted per class.
2. **Vector route:** CLC polygons (GeoPackage) through `Microsoft.Data.Sqlite` (already a package) and NetTopologySuite
   (already a package), intersected with UAT polygons. Exact areas, but millions of vertices and polygon overlays:
   minutes to tens of minutes and much memory.
3. **GDAL** (`MaxRev.Gdal.Core`, MIT wrapper plus native runtimes): declined for the reasons of ADR-0017.
4. **Wait** for the EEA services and decide with measured sizes.

## Decision (proposed)
Option 4 now; then option 1 with the minimal GeoTIFF reader if the downloaded file is a single-band byte GeoTIFF with
LZW or Deflate (else LibTiff.NET), after the CLMS data policy is quoted and the file measured.
- **Artifact:** `ro-land-cover-uat` (UAT, county, national; epochs 2000, 2006, 2012, 2018 and any later one): the share
  of each level-1 class (5) and level-2 class (15) in the UAT's area, in %, with the class legend's names. 3,224 places
  × 4 epochs × 20 shares = 257,920 observations ≈ 15 MB uncompressed at the 60 bytes per observation measured on
  `ro-local-budget-uat` (2026-12-06). Level 3 (44 classes) would be 567,424 observations (≈ 34 MB): left out unless asked.
  No direction (land cover is not better or worse); credit "© European Union, Copernicus Land Monitoring Service, EEA".
- **Build-time budget:** download once (size to be measured), cell → UAT table once (about 24 million point lookups,
  estimated 1–2 minutes), counts per epoch in seconds; cached by file SHA-256 (ADR-0049).

## Consequences
- Nothing is built or added in this wave. The ADR waits for the EEA services; the owner accepts or changes it then.
- With option 1 and our own reader, no package is added; with LibTiff.NET, one BSD-3-Clause managed package.
- Changes between epochs are partly method changes (CLC's own change layers exist); the descriptions will say so.

2026-12-07: retry (one request each, about 0.3-0.7 s): land.copernicus.eu/en/products/corine-land-cover, .../clc2018 and /en/data-policy, image.discomap.eea.europa.eu/arcgis/rest/services and sdi.eea.europa.eu/catalogue/srv/eng/catalog.search all answered 503; retry later.

2026-12-07 (wave 22 Q, later): the same five URLs, one request each, 2 s apart: all 503 again; no build; retry in a later wave.
