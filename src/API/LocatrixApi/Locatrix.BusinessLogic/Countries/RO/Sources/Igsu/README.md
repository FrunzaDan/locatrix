# Igsu: flood zones

## What it is

The emergency inspectorate's flood-risk zones, a File Geodatabase (ADR-0017). `FloodZonesSource` reads the zip through
`Core/Formats/FileGdb`; `FloodZoneAnalysis` runs once per source file and feeds both builders, so the zones are not read
twice (`FloodTiler`, `FloodShare`, `FloodValidity`, `FloodResultFile`, `FloodTileProperties` are its parts).

- Cache (`data/raw/_computed/flood-analysis/`, ADR-0071): key = `AnalysisVersion` + its own files (`CodePaths`: the
  flood files, `Core/Formats/FileGdb/`, `Core/Tiles/MvtEncoder.cs`, `TileMath.cs`) + the NetTopologySuite version + tile
  spec + zip SHA-256 + geography hash; the UAT polygons' own hash sits beside it (`flood-analysis-polygons/`). An edit
  that may change the result: bump `AnalysisVersion` and pin the new hash in `FloodGoldenTests` (it fails until then).

## Sources

- `igsu-risk-zones` - IGSU via data.gov.ro - CC-BY-4.0 (commercial use allowed).

## Builds

Overlay `ro-flood-zones` (tiles, `FloodZonesOverlayBuilder`) and dataset `ro-flood-zone-share` (UAT shares,
`FloodZoneShareBuilder`).

## Known source defects

- `Core/Formats/FileGdb` is read-only, streamed from the cached zip: v10 uncompressed tables, 32-bit ids, 2D polygons,
  coded domains from `GDB_Items`. Anything else throws `FileGdbNotSupportedException` (the step fails, nothing is guessed).
- Fixture: `Locatrix.Tests/Fixtures/igsu-nz-sample.gdb.zip` (8 real rows).

## Adding to it

Another flood product reads the same `FloodZoneAnalysis` result; do not open the geodatabase a second time.
