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
- CO is mg.m-3.
- BaP, As, Cd, Ni (ng.m-3) and Pb: sampled days only, unsampled = -1.

## Adding to it

A new pollutant: its unit and rule in `AirQualitySummaries`.
