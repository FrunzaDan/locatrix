# Anm: weather stations, RO-ADAPT climate and daily climate grids

## What it is

The national meteorological service. `WeatherStationsOverlayBuilder` publishes the station network with yearly means
from quality-controlled daily data. `RoAdapt/` builds climate-projection indicators per UAT (`RoAdaptCsv` streams the
yearly tables; spec kind `roadapt-climate`). `ClimateUatBuilder` reads the daily 1 km grids (NetCDF-4, PureHDF;
ADR-0068): `ClimateGridReader` one day per read, `ClimateCellTable` cell centre → UAT, `ClimateYearReduction` per UAT;
both cached under `data/raw/_computed/ro-climate-uat-*` (per file by its SHA-256). Cache keys (ADR-0071):
`ClimateGridReader.AnalysisVersion` + its own files (`CodePaths`: reader, cell table, reduction, `LowestLevelLocator`) +
the NetTopologySuite and PureHDF versions + file SHA-256, grid signature and UAT polygons' hash. An edit that may change
a result: bump `AnalysisVersion` and pin the new hash in `ClimateGoldenTests` (it fails until then).

## Sources

- `anm-climate`, `anm-climate-grids` (via data.gov.ro), `roadapt` (RO-ADAPT) - ANM - CC-BY-4.0, commercial use allowed.

## Builds

Overlay `ro-weather-stations` (2025: mean, lowest and highest air temperature, precipitation). Six specs of kind
`roadapt-climate`: `ro-roadapt-{dry-spells,heat-waves,heating-degree-days,hot-days,precipitation,temperature}`.
`ro-climate-uat` (modelled, scenario "ANM 1 km"): `tmax_mean`, `tmin_mean`, `precipitation_total`, `hot_days`,
`frost_days` per UAT, county, country, 1961 – last complete year.

## Known source defects

- 20 stations lack a location (not placed).
- RO-ADAPT: UAT `ID` = SIRUTA, county = ISO letters, region = 1-8 (`RoAdaptClimateBuilder`).
- Bucharest comes as six sectors, so the UAT takes county B's value (reported).
- Percentiles are across the models (found from the data, not documented).
- `tr` contradicts its definition (lower than `txge35`), so it is not used.
- Values and band edges: 2 decimals, rounded only after the 30-year means (earlier rounding lost 3.7 % in places).
- No national value: colours fall back to the shown places' average.
- Grids: not one grid for all years (1961: 972 × 483 cells; 2024–2025: temperatures 1,016 × 497, precipitation
  1,300 × 621; all 0.01°) and the observation day's window changes (1961 "18 - 18 UTC"; 2025 tmax "06 - 18", tmin
  "18 - 06", precipitation "06 - 06"): listed by year in the build report. No CRS in the files (degrees, read as WGS 84).
- Grids: the temperature files' `description` attribute is the precipitation text; `history` holds a person's name
  and e-mail (never copied). Some precipitation cells lack values on some days (left out of that year, reported).

## Adding to it

A new RO-ADAPT variable: a spec file of kind `roadapt-climate`; a new station field: `WeatherStationsOverlayBuilder`;
a new grid index: `ClimateGridReader.Threshold` and an indicator in `ClimateUatBuilder`.
