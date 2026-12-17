# ADR-0069: CORINE Land Cover shares per UAT

**Status:** Proposed (wave 20b, 2026-12-06; nothing built). Builds on ADR-0049 and ADR-0017.

## Decision (proposed)
- Wait for the EEA services (they answered 503); then the raster route (100 m) with our own minimal reader if the file
  is a single-band byte GeoTIFF with LZW or Deflate (else `BitMiracle.LibTiff.NET`, BSD-3-Clause), after the CLMS data
  policy is quoted and the file measured. GDAL stays declined (ADR-0017).
- **Dataset** `ro-land-cover-uat` (UAT, county, national; epochs 2000 onward): the share of each level-1 (5) and
  level-2 (15) class in the UAT's area, %; no direction. Credit "© European Union, Copernicus Land Monitoring Service,
  EEA". Level 3 left out unless asked. Cells assigned to UATs once per boundary edition (cached, ADR-0049).
  Descriptions say changes between epochs are partly method changes.
