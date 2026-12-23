# Anm: weather stations, RO-ADAPT climate and daily climate grids

## What it is

The meteorological service: station network with yearly means; RO-ADAPT projections per UAT (`RoAdapt/`, kind
`roadapt-climate`); daily 1 km grids (NetCDF-4 via PureHDF, ADR-0068) reduced per UAT by `ClimateUatBuilder`, cached
in `data/raw/_computed/ro-climate-uat-*` (ADR-0071). An edit that may change a grid result: bump
`ClimateGridReader.AnalysisVersion` and pin the new hash in `ClimateGoldenTests`.

## Sources

- `anm-climate`, `anm-climate-grids` (via data.gov.ro), `roadapt` (RO-ADAPT) - ANM - CC-BY-4.0, commercial use allowed.

## Builds

Overlay `ro-weather-stations` (2025 temperatures, precipitation); six `roadapt-climate` specs
`ro-roadapt-{dry-spells,heat-waves,heating-degree-days,hot-days,precipitation,temperature}`;
`ro-climate-uat` (modelled, "ANM 1 km": `tmax_mean`, `tmin_mean`, `precipitation_total`, `hot_days`, `frost_days`,
1961 to the last complete year).

## Known source defects

- 20 stations lack a location (not placed).
- RO-ADAPT: UAT `ID` = SIRUTA, county = ISO letters, region = 1-8. Bucharest comes as six sectors, so the UAT takes
  county B's value (reported). Percentiles are across models (found from the data, undocumented). `tr` contradicts its
  definition (lower than `txge35`): not used. No national value.
- Grids: the grid changes by year, and so does the observation window: listed per year in the report. No CRS (read as WGS 84).
- Grids from 2023 against 38 ANM stations (45 drawn, those with enough years; 2026-12-22): hot days and `tmax_mean` fit as before (no break flag); `frost_days` come out about 12 a
  year too few and `tmin_mean` about 0.7 °C too high (night hours only). Do not compare those two across 2023.
- Grids: temperature files' `description` is the precipitation text; `history` holds a person's name and e-mail
  (never copied). Some precipitation cells lack days (left out of that year, reported).

## Adding to it

RO-ADAPT variable: a `roadapt-climate` spec. Station field: `WeatherStationsOverlayBuilder`. Grid index:
`ClimateGridReader.Threshold` and an indicator in `ClimateUatBuilder`.
