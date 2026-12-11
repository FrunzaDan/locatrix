# ADR-0016: Vector tiles as PMTiles archives, written by the .NET pipeline

**Status:** Accepted (2026-12-02). Extends the overlay contract of ADR-0013.

## Context
Street-level layers (POIs, population grids, risk zones) would be tens of MB as GeoJSON. MapLibre draws Mapbox Vector
Tiles natively. Constraints: .NET only (ADR-0002), static files (ADR-0001), no tile server. Rejected: tippecanoe (C++)
and Planetiler (Java) as native tools outside .NET; NetTopologySuite.IO.VectorTiles.Mapbox (stale, no per-tile clip);
z/x/y folders (thousands of files).

## Decision
Our own MVT 2.1 encoder and PMTiles v3 writer in BusinessLogic (`Tiles/`: `TileMath`, `MvtEncoder`, `VectorTiler`,
`PmTilesWriter`), using NetTopologySuite for simplification and clipping. PMTiles spec is public domain/CC0
(github.com/protomaps/PMTiles, verified 2026-12-02). No new NuGet package.
- Contract: `OverlayInfo.tiles = {path, layer, minZoom, maxZoom}`; the GeoJSON is still published for downloads.
  Tiled overlays cannot declare `measures`.
- Web: `pmtiles` (npm, BSD-3-Clause; dependency `fflate` MIT) as a MapLibre protocol.
- Hosts must answer `Range` with 206 and not re-compress `.pmtiles`.
- First layer: protected areas, zoom 0–11, 5.9 MB archive; the whole country at zoom 6–7 reads 212–328 KB of tiles
  instead of 1.2 MB gzipped GeoJSON. Rebuilding gives byte-identical archives.

## Consequences
+ Street-level detail without large downloads; everything stays in .NET and static files.
− We own a format writer, checked by unit tests, the reference readers (`pmtiles` JS, `@mapbox/vector-tile`, BSD-3)
  and e2e. A layer over 10 MB is a build-report warning.

## Amendments
- **2026-12-02, UAT boundaries as tiles.** `CountryInfo.boundaryTiles = {<level>: {path, layer, minZoom, maxZoom,
  boundsPath}}`; `boundsPath` is each place's bbox. The coverage is simplified per zoom as a whole
  (`VectorTiler.TileCoverage`): overlap ≤ 0.23 px² per zoom instead of ~300 px². UATs zoom 0–10, 6.9 MB archive;
  whole-country view 232 KB instead of 1.9 MB. A failed archive read falls back to the GeoJSON. Counties stay GeoJSON.
- **2026-12-03, drawable polygons.** MapLibre skips a polygon over 65,535 vertices per segment and keeps only 500
  rings. `FloodTiler.Drawable` keeps tile polygons under 32,768 vertices and 500 rings, by coarser simplification
  first, cutting last.
