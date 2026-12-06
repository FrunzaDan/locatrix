# Anm: weather stations and RO-ADAPT climate

## What it is

The national meteorological service. `WeatherStationsOverlayBuilder` publishes the station network with yearly means
from quality-controlled daily data. `RoAdapt/` builds climate-projection indicators per UAT (`RoAdaptCsv` streams the
yearly tables; spec kind `roadapt-climate`).

## Sources

- `anm-climate` - ANM - CC-BY-4.0; `roadapt` - ANM (RO-ADAPT) - CC-BY-4.0 (commercial use allowed).

## Builds

Overlay `ro-weather-stations` (2025: mean, lowest and highest air temperature, precipitation). Six specs of kind
`roadapt-climate`: `ro-roadapt-{dry-spells,heat-waves,heating-degree-days,hot-days,precipitation,temperature}`.

## Known source defects

- 20 stations lack a location (not placed).
- RO-ADAPT: UAT `ID` = SIRUTA, county = ISO letters, region = 1-8 (`RoAdaptClimateBuilder`).
- Bucharest comes as six sectors, so the UAT takes county B's value (reported).
- Percentiles are across the models (found from the data, not documented).
- `tr` contradicts its definition (lower than `txge35`), so it is not used.
- Values and band edges are published to 2 decimals, rounded only after the 30-year means (earlier rounding lost 3.7 %
  in places).
- No national value: colours fall back to the shown places' average.

## Adding to it

A new RO-ADAPT variable: a spec file of kind `roadapt-climate`; a new station field: `WeatherStationsOverlayBuilder`.
