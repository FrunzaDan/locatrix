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
  definition (lower than `txge35`): not used. Values rounded to 2 decimals only after the 30-year means (earlier
  rounding lost 3.7 %). No national value: colours use the shown places' average.
- Grids: the grid changes by year (1961: 972 × 483; 2024–2025 temperatures 1,016 × 497, precipitation 1,300 × 621;
  all 0.01°), and so does the observation window (1961 "18 - 18 UTC"; 2025 tmax "06 - 18", tmin "18 - 06",
  precipitation "06 - 06"): listed per year in the report. No CRS (read as WGS 84).
- Grids: temperature files' `description` is the precipitation text; `history` holds a person's name and e-mail
  (never copied). Some precipitation cells lack days (left out of that year, reported).

## Adding to it

RO-ADAPT variable: a `roadapt-climate` spec. Station field: `WeatherStationsOverlayBuilder`. Grid index:
`ClimateGridReader.Threshold` and an indicator in `ClimateUatBuilder`.
