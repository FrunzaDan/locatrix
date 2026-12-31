# MmapNoise: strategic noise maps

## What it is

The environment ministry's noise maps of stage IV (Directive 2002/49/EC, Law 121/2019), for the traffic of 2021: main roads outside cities, five
stretches of main railway, Henri Coandă airport. `NoiseSource` streams the polygons of 5 dB bands, `NoiseOverlayBuilder` merges them per origin into three
classes of 10 dB, `NoiseAreaBuilder` measures km² per UAT (`Core/Geography/PlacePolygons`, EPSG:3035). The roads' lines are in [Cnair](../Cnair/README.md).

## Sources

- `mmap-noise-maps` - Ministerul Mediului, Apelor și Pădurilor via data.gov.ro, three packages - CC-BY-4.0. Changes must be marked and not shown as official.

## Builds

Overlays `ro-noise-day` (Lden, from 55 dB), `ro-noise-night` (Lnight, from 50 dB); dataset `ro-noise-area` (ratio `ro-noise-area-share`).

The overlays' merged areas and vector tiles are kept on disk (`NoiseMapCut`, `_computed/ro-noise-day` and `ro-noise-night`, ADR-0071): bump
`NoiseMapCut.AnalysisVersion` with any change to them.

A UAT no band touches has **no value, not 0**: city streets and most roads are not mapped (ADR-0141).

## Known source defects

- Bands below 55 (Lden) and 50 (Lnight) dB are left out: only some maps have them.
- The bands do not name their road or railway; the table `ExposureValue` does, but has no shapes.
- `ExposureValue` agrees with the shapes for railways (116.0 km² from 55 dB) and Otopeni (63.6 km²), not for roads: 2,245 km² against 1,076 km² of shapes
  (one section, RD_RO_00_88, has 576 km²). The shapes are used; the table is not published.
- The road shapes follow 99.6 % of the 3,876 km of [main roads](../Cnair/README.md); DN7 km 512.82-526.45 has none (checked 2026-12-29).
- The table names say "IncludingAgglomeration"; the package of the roads says outside agglomerations.

## Adding to it

Stage V (2027, traffic of 2026): update `NoiseSource.Period` and the notes. City maps, if published: another entry in `NoiseSource.Packages`.
