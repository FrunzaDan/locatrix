# ADR-0016: Vector tiles as PMTiles archives, written by the .NET pipeline

**Status:** Accepted (2026-12-02). God's Eye phase D groundwork; extends the overlay contract of ADR-0013.

## Context
Phase D (Documentation/Research/05-gods-eye.md §3, §7) brings street-level layers: hundreds of thousands of
points (POIs), 100 m to 1 km population grids, risk-zone polygons. As whole GeoJSON files they would be tens of MB,
downloaded before anything is drawn. The overlays of phase C are already at the limit: protected areas are
simplified to about 50 m so the file stays near 1.2 MB gzipped, which is too coarse at street zoom. MapLibre
draws vector tiles (Mapbox Vector Tile, MVT) natively; they only need to be produced and served.

Constraints: the backend is .NET only (ADR-0002); artifacts are static files (ADR-0001); every dependency's licence
is checked; nothing may need a tile server.

## Options
1. **tippecanoe** (C++, BSD-2) run by the pipeline. The reference tool, but a native binary outside .NET: it
   breaks ADR-0002 and has to be installed on every machine that builds.
2. **Planetiler** (Java, Apache-2.0). Same problem, plus a JVM.
3. **NetTopologySuite.IO.VectorTiles.Mapbox** (MIT) for MVT encoding, our own archive writer. Last release
   2024-08 and it pulls protobuf-net 2.4.0; it does not clip or simplify per tile, so we would write that anyway.
4. **Our own MVT encoder and PMTiles writer in BusinessLogic**, using NetTopologySuite (already used, BSD-3) for
   projection-space simplification and clipping. MVT 2.1 is a small protobuf schema; PMTiles v3 is a
   single-file archive whose specification is public domain/CC0 (reference implementations BSD-3, verified
   2026-12-02 in github.com/protomaps/PMTiles `LICENSE` and `spec/v3/spec.md`).
5. **Folders of z/x/y files.** No extra format, but thousands of small files in git and in every deploy.

## Decision
Option 4, with PMTiles as the archive (one file per tiled overlay, read with HTTP Range requests; no server).
- `Locatrix.BusinessLogic/Tiles/`: `TileMath` (Web Mercator, Hilbert tile ids), `MvtEncoder` (MVT 2.1, extent
  4096), `VectorTiler` (per zoom: simplify by one tile unit, clip each tile with a 64-unit buffer, recursively from
  the parent tile), `PmTilesWriter` (v3: gzip tiles and directories, clustered, identical tiles stored once,
  leaf directories when the root would pass 16 KiB). No new NuGet package.
- Contract (optional, additive, schema version stays 1): `OverlayInfo.tiles = { path, layer, minZoom, maxZoom }`.
  The GeoJSON `path` is still published (download and points' cards); when `tiles` is set, the map draws from
  the archive instead and never downloads the GeoJSON for drawing. Features in tiles carry `id`, `name` and the
  declared properties that have a value (MVT has no null). A builder opts in with `OverlayDraft.Tiles` and may
  give each feature a full-resolution `DetailGeometry` for the tiles while the GeoJSON stays simplified.
- Tiled overlays cannot declare `measures`: the web app computes measure classes from every feature's value,
  which a tiled layer does not download. The publisher rejects that combination.
- Web app: `pmtiles` (npm, BSD-3-Clause, one dependency `fflate` MIT) registered once as a MapLibre protocol;
  the map component takes a feature layer from either GeoJSON data or a PMTiles URL (`source-layer` = `layer`).
- Hosting must answer `Range` requests with 206 and must not re-compress `.pmtiles` files. Verified for the e2e
  static server and the Angular dev server (`./run.sh`); the production host must be checked when it is chosen.
  A failed tile read is reported in the layer panel ("could not be loaded"), as a failed file is.
- First tiled overlay: protected areas (1,578 sites), from the full-resolution source polygons, zoom 0–11; MapLibre
  over-zooms above 11, where one tile unit is 4.8 m in Web Mercator (about 3.3 m on the ground in Romania).
  Measured 2026-12-02: 5,580 tiles, **5.9 MB** archive, about 90 s to build (zoom 0–12 would be 10 MB). Reading cost:
  the whole country at zoom 6–7 is 212–328 KB of tiles, where the GeoJSON is 1.2 MB gzipped (4.9 MB raw);
  a street-level view needs a few tiles of at most 15 KB. Sites smaller than one tile unit appear from the zoom
  where they are larger (all 1,578 from zoom 11). Rebuilding the same input gives a byte-identical archive, so the
  version stays.

## Consequences
+ Street-level detail without large downloads; the same path serves POIs, grids and risk zones later.
+ Everything stays in .NET and in the static artifact model; one file per layer, versioned like the others.
− We own a format writer. It is checked by unit tests against the specifications' examples and a test-side reader,
  by the reference readers (`pmtiles` JS and `@mapbox/vector-tile`, both BSD-3: every tile of the protected-areas
  archive decodes, and a point in Retezat falls in the four sites that cover it), in the e2e suite and visually.
− Archives are binary files in git. Each publish replaces the file; the build report states its size, and a
  layer over 10 MB is a warning to reconsider zooms or hosting (git LFS or object storage is a later decision).
− The self-hosted basemap (a Romania extract of the Protomaps build) is a separate decision: it needs the
  `pmtiles extract` tool and a host for a file of hundreds of MB, which the owner decides.
