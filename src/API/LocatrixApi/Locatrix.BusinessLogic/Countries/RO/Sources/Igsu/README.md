# Igsu: flood zones

## What it is

The emergency inspectorate's flood-risk zones, a File Geodatabase (ADR-0017). `FloodZoneAnalysis` reads it once per
file and feeds both builders; cached in `data/raw/_computed/flood-analysis/` (ADR-0071). An edit that may change the
result: bump `AnalysisVersion` and pin the new hash in `FloodGoldenTests`.

## Sources

- `igsu-risk-zones` - IGSU via data.gov.ro - CC-BY-4.0 (commercial use allowed).

## Builds

Overlay `ro-flood-zones` (tiles) and `ro-flood-zone-share` (UAT shares).

## Known source defects

- `Core/Formats/FileGdb` reads only v10 uncompressed tables, 32-bit ids, 2D polygons and `GDB_Items` coded domains;
  anything else throws `FileGdbNotSupportedException` (the step fails, nothing is guessed). Fixture:
  `Locatrix.Tests/Fixtures/igsu-nz-sample.gdb.zip` (8 real rows).

## Adding to it

ANAR's newer flood zones are a layer of their own ([Anar](../Anar/README.md), ADR-0143). Another product of this file reads the `FloodZoneAnalysis` result; never open the geodatabase twice.
