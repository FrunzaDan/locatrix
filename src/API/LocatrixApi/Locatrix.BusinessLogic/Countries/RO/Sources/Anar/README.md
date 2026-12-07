# Anar: rivers, lakes and dams

## What it is

The water authority's hydrography (rivers, lakes, dams) as three map overlays. `AnarHydrography` reads the shapefile
zip (`Core/Formats/Shapefile`), converts Stereo70 (EPSG:3844) to WGS 84 and simplifies; `AnarOverlayBuilders`
publishes the layers.

## Sources

- `anar-hydrography` - Administratia Nationala "Apele Romane" via data.gov.ro - CC-BY-4.0 (commercial use allowed).
- `anar-uwwtd` - ANAR's Directive 91/271/EEC report (urban wastewater) via data.gov.ro - CC-BY-4.0; read by the
  `points` spec `ro-wastewater-plants` (`Sources/Tabular`).

## Builds

Overlays `ro-rivers`, `ro-lakes`, `ro-dams`; `ro-wastewater-plants` and `ro-wastewater-agglomerations` are `points` spec files citing `anar-uwwtd`.

## Known source defects

- `ShapefileReader` streams SHP + DBF from a zip (`.cpg` encoding; Z/M read as 2D). Stereo70 to WGS 84 uses an oblique
  stereographic projection plus EPSG:15995 (`Core/Geography/ObliqueStereographic`, about 3 m).
- The rivers file is a 249 MB SHP read in seconds, simplified to 3 m while reading.
- ANAR's Danube length is 1,873 km: shown as the source's figure.
- Importance categories outside A-D and classes outside I-V are "not stated" (warnings).
- The dam holder is never published (it can name a person).

## Adding to it

A new layer: a builder in `AnarOverlayBuilders.cs` over `AnarHydrography`; register it in the module class.
