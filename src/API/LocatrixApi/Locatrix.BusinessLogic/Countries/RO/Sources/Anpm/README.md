# Anpm: air quality

## What it is

The environment agency's air-quality stations and measurements. `AirQualityStationsOverlayBuilder` publishes the
stations; `AirQualityMeasurements` reads the measurement files and `AirQualitySummaries` computes the yearly values by the EU
Directive's rules (Annex IV and VII).

## Sources

- `anpm-air-quality` (stations) and `anpm-air-quality-measurements` - ANPM via data.gov.ro - CC-BY-4.0.

## Builds

Overlay `ro-air-quality-stations`.

## Known source defects

- ANPM's measurement D names people: only station facts are published.
- E1a: validity 1/2/3; a mean only with 90 % capture; bad or repeated values are reported, never averaged.
- Ozone (`OzoneOf`): Annex VII 8-hour means and the summer-month rule, not the 90 % rule; times as written (+02:00).
- CO is in mg.m-3 (`UnitOf`). SO2, CO and benzene use the 90 % rule; `Daily8HourMaxima` serves ozone and CO.
- BaP, As, Cd, Ni (ng.m-3) and Pb: sampled days only, unsampled days are -1. `SampledSummary` counts valid days per
  calendar year against the Annex IV time coverage by assessment type.

## Adding to it

A new pollutant: its unit and rule in `AirQualitySummaries`; the station fields stay in the overlay builder.
