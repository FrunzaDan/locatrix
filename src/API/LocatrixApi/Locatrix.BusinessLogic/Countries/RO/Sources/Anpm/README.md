# Anpm: air quality

## What it is

The environment agency's air-quality stations; yearly values computed by the EU Directive's rules (Annex IV and VII)
in `AirQualitySummaries`.

## Sources

- `anpm-air-quality` (stations) and `anpm-air-quality-measurements` - ANPM via data.gov.ro - CC-BY-4.0.

## Builds

Overlay `ro-air-quality-stations`.

## Known source defects

- Measurement D names people: only station facts are published.
- E1a validity 1/2/3; a mean needs 90 % capture; bad or repeated values are reported, never averaged.
- Ozone: Annex VII 8-hour means and the summer-month rule; times as written (+02:00). CO is mg.m-3. SO2, CO and
  benzene use the 90 % rule.
- BaP, As, Cd, Ni (ng.m-3) and Pb: sampled days only, unsampled = -1; valid days counted per year against Annex IV
  coverage by assessment type.

## Adding to it

A new pollutant: its unit and rule in `AirQualitySummaries`.
