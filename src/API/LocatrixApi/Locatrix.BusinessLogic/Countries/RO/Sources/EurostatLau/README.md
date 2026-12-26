# EurostatLau: functional urban areas

## What it is

Romania's sheet of Eurostat's list of local administrative units (LAU): the urban area of each UAT, and whether it is its city or its commuting zone.

## Sources

- `eurostat` - European Commission, Eurostat - `eurostat-reuse` (commercial use allowed); the source file is in `Sources/Eurostat`.

## Builds

`ro-functional-urban-areas` (`FunctionalUrbanAreasBuilder`). `ro-lau-degurba` reads the same file with a `table` spec.

## Known source defects

- An empty FUA cell is an answer (in no urban area), not a missing value: 1,781 UATs, 67 municipalities among them.
- The file is "LAU 2025"; its `PERIOD` says 2024 for Romania.
- The areas were redrawn since 2021: one period only, never a trend.

## Adding to it

A new list is a new URL (`Url`), here and in `ro-lau-degurba`. A new or renamed area stops the build: add it to `Areas` and to its Romanian texts.
