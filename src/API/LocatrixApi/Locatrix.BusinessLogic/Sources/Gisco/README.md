# Sources/Gisco: census grid

The 2021 census on a 1 km grid as GISCO publishes it per country (Romania: INS). `PopulationGridBuilder` cuts every
UAT by the cells (ADR-0022); `PopulationGridOverlayBuilder` tiles the inhabited cells. `PlaceCentresStep` writes each
UAT's centre, the inhabited cell its residents live closest to (`PlaceCentres`, ADR-0105), for the distances between places.

## Sources

- `gisco-education` - Eurostat (GISCO), schools with positions per country - Eurostat reuse policy; read by a country's
  school layers (`EducationServicesSource`; Romania: `Countries/RO/Sources/Edu`), never its telephone or e-mail columns.
- `gisco-census-grid` - Eurostat (GISCO), data from INS - CC-BY-4.0 (commercial use allowed).

## Builds

`ro-population-grid-uat`, `ro-population-grid` (overlay), `place-centres` (`geo/<CC>/centres.json`); `ro-osm-health-distance` (in `Sources/Osm`) reuses the grid.

## Known source defects

- Thresholds are the EU 2019/1130 ones (300 and 1,500 per cell) only. This is not DEGURBA.
- Border cells are shared by area: a UAT's residents are an area-weighted estimate, not a count.
