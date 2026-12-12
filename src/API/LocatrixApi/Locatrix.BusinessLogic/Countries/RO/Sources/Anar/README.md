# Anar: rivers, lakes, dams and wastewater

## What it is

The water authority's hydrography as three overlays: `AnarHydrography` reads the shapefile zip, converts Stereo70
(EPSG:3844) to WGS 84 and simplifies.

## Sources

- `anar-hydrography` - Administratia Nationala "Apele Romane" via data.gov.ro - CC-BY-4.0 (commercial use allowed).
- `anar-uwwtd` - ANAR's Directive 91/271/EEC (urban wastewater) report via data.gov.ro - CC-BY-4.0.

## Builds

Overlays `ro-rivers`, `ro-lakes`, `ro-dams`; `points` specs `ro-wastewater-plants`, `ro-wastewater-agglomerations`
(`Sources/Tabular`).

## Known source defects

- Stereo70 to WGS 84: oblique stereographic plus EPSG:15995 (about 3 m). The rivers SHP is 249 MB, simplified to 3 m
  while read.
- ANAR's Danube length is 1,873 km: shown as the source's figure.
- Importance categories outside A-D and classes outside I-V are "not stated" (warnings).
- Dam CD_1185 "Pozitie lipsa în REBAR" (position missing) sits at 46.2° S: a dam more than 0.5° outside the country's
  bbox is left out with a `value.invalid` warning (`OutsideCountry`). Iron Gates II (AB_0118, on the Danube) lies
  outside every UAT polygon but inside the bbox: it stays.
- The dam holder is never published (it can name a person).

## Adding to it

A new layer: a builder in `AnarOverlayBuilders.cs` over `AnarHydrography`.
