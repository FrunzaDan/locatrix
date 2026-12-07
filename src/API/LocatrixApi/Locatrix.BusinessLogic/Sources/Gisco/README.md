# Sources/Gisco: census grid

## What it is

A statistics office's 2021 census on a 1 km grid, as GISCO publishes it per country (Romania: INS). The texts name the
office and the census-grid neighbours the pack gives (`StatisticsOffice`, `CensusGridNeighbours`). `CensusGridSource` reads the CSV;
`PopulationGridBuilder` cuts every UAT by the squares and shares border cells by area (ADR-0022);
`PopulationGridOverlayBuilder` draws the inhabited cells as tiles.

## Sources

- `gisco-census-grid` - Eurostat (GISCO), data from INS - CC-BY-4.0 (commercial use allowed).

## Builds

- `<cc>-population-grid-uat` (`ro-…`, the id made from the pack's code): UATs projected with `Core/Geography/Laea3035` (EPSG:3035), inhabited area,
  population-weighted density, residents in cells of at least 300 and at least 1,500 inhabitants.
- `ro-population-grid` (overlay): inhabited cells as tiles z6-10 with five density classes (`style.ordered`); the
  GeoJSON is one merged outline per class.
- `ro-osm-health-distance` (in `Sources/Osm`) reuses the grid pieces (`PopulationGridBuilder.Pieces`).

## Known source defects

- Thresholds are the EU 2019/1130 ones (300 and 1,500 inhabitants per cell) only. This is not DEGURBA.
- Border cells are shared by area, so a UAT's residents are an area-weighted estimate, not a count.

## Adding to it

A new grid year or country: extend `CensusGridSource`, add its `*.source.json` licence, keep the EU thresholds in one place.
