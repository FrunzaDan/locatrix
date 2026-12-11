# Sources/Gisco: census grid

## What it is

The 2021 census on a 1 km grid as GISCO publishes it per country (Romania: INS). `CensusGridSource` reads the CSV;
`PopulationGridBuilder` cuts every UAT by the cells and shares border cells by area (ADR-0022);
`PopulationGridOverlayBuilder` tiles the inhabited cells. Office and neighbour words come from the pack.

## Sources

- `gisco-census-grid` - Eurostat (GISCO), data from INS - CC-BY-4.0 (commercial use allowed).

## Builds

- `ro-population-grid-uat`: inhabited area, population-weighted density, residents in cells of at least 300 and
  1,500 inhabitants (EPSG:3035).
- `ro-population-grid` (overlay, z6-10, five density classes).
- `ro-osm-health-distance` (in `Sources/Osm`) reuses the grid pieces.

## Known source defects

- Thresholds are the EU 2019/1130 ones (300 and 1,500 per cell) only. This is not DEGURBA.
- Border cells are shared by area: a UAT's residents are an area-weighted estimate, not a count.

## Adding to it

A new grid year or country: extend `CensusGridSource` and add its `*.source.json`.
