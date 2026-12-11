# ADR-0069: CORINE Land Cover shares per UAT

**Status:** Proposed (wave 20b, 2026-12-06; ADR only, nothing built). Builds on ADR-0049 and ADR-0017.

## Context
- CORINE Land Cover (CLC), Copernicus Land Monitoring Service (CLMS), run by the EEA: 44 classes in 3 levels (5, 15,
  44), minimum mapping unit 25 ha, epochs 1990, 2000, 2006, 2012, 2018 (CLC2018 DOI
  10.2909/960998c1-1870-4e82-8051-6485205ebbac), as a 100 m raster and as vector polygons. CLC 2024 not verified.
- **Access not possible yet:** https://land.copernicus.eu/en/products/corine-land-cover, `…/clc2018` and
  `…/en/data-policy`, image.discomap.eea.europa.eu/arcgis/rest/services and sdi.eea.europa.eu answered **503**
  ("Temporary disruption to European Environment Agency online services") on 2026-12-04, 2026-12-06 and twice on
  2026-12-07 (one request each). CLMS downloads need a login (not tried). File sizes not measured.
- **Licence:** the EEA legal notice (https://www.eea.europa.eu/en/legal-notice, read 2026-12-06): "EEA materials are
  published under the CC-BY license" and "may be re-used without prior permission, free of charge, for commercial or
  non-commercial purposes, provided that the EEA is always acknowledged as the original source of the material and
  that the original meaning or message of the content is not distorted." The CLMS data policy page is **not read**
  (503); it must be quoted before a build.
- Options: a managed GeoTIFF reader (our own minimal one, or `BitMiracle.LibTiff.NET` 2.4.660, BSD-3-Clause, read
  2026-12-06); the vector route (GeoPackage via existing packages; exact but slow and memory-heavy); GDAL (declined,
  ADR-0017); wait.

## Decision (proposed)
- Wait for the EEA services; then the raster route with our own minimal reader if the file is a single-band byte
  GeoTIFF with LZW or Deflate (else LibTiff.NET), after the data policy is quoted and the file measured.
- **Dataset** `ro-land-cover-uat` (UAT, county, national; epochs 2000 onward): the share of each level-1 (5) and
  level-2 (15) class in the UAT's area, %; no direction. Credit "© European Union, Copernicus Land Monitoring Service,
  EEA". Level 3 left out unless asked. Cells assigned to UATs once per boundary edition (cached, ADR-0049).

## Consequences
- Nothing built yet; retry the URLs in a later wave. Changes between epochs are partly method changes; descriptions
  will say so.
