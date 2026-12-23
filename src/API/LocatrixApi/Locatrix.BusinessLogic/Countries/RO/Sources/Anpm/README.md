# Anpm: air quality

## What it is

The environment agency's air-quality stations; yearly values computed by the EU Directive's rules (Annex IV and VII)
in `AirQualitySummaries`. The yearly means of PM2.5, PM10 and NO2 in earlier years: `AirQualityHistory` (ADR-0108).

## Sources

- `anpm-air-quality` (stations) and `anpm-air-quality-measurements` - ANPM via data.gov.ro - CC-BY-4.0.

## Builds

Overlay `ro-air-quality-stations`: `pm25Mean` is the latest year, `pm25Mean2023` an earlier one. Read by the view `air`.

## Known source defects

- Measurement D names people: only station facts are published.
- A series can cover a part of the year only (OT-3 and AB-4 in 2024): shares are taken of the calendar year.
- Positions change between yearly reports: rounding (up to 0.7 km), a real move (EM-1, 210 km), an error (DJ-7 in 2023).
- Seven stations have a new code since 2022-01-01 (CS-1, DB-1, GJ-1, GL-5, SJ-1, TM-7, TR-2): matched by name and place.
- B-5 repeats one PM10 value for 228 hours in October 2024, all marked valid: kept as published.
- CO is mg.m-3.
- BaP, As, Cd, Ni (ng.m-3) and Pb: sampled days only, unsampled = -1.

## Adding to it

A new pollutant: its unit and rule in `AirQualitySummaries`.
