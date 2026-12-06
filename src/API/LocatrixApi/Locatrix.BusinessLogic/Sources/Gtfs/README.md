# Sources/Gtfs: static GTFS city transit

## What it is

Reads static GTFS feeds (`GtfsFeed`), lists them in `GtfsFeedSources` and builds counts per UAT with
`GtfsStaticBuilder` for specs of kind `gtfs-static` (`GtfsStaticKind`). Counts only: stops, routes, trips.

## Sources

The feeds are listed in `GtfsFeedSources.cs`: TPBI (Bucharest) and 16 city feeds from external.gtfs.ro (`gtfs-tpbi`,
`gtfs-ro-arad`, `gtfs-ro-cluj`, ...). Licence: not stated (open question O16), so they are recorded as such.

## Builds

`ro-city-transit` (spec `Countries/RO/Specs/transport/ro-city-transit.json`) and its ratio `ro-city-transit-per-1000`.

## Known source defects

- Oradea has 14 stops in Hungary (`geo.outside`).
- Sinaia's calendar ends 2026-12-30; after that the build warns `gtfs.expired`.
- Hand checks use ANCPI's full polygons, not `boundaries-lau.geojson` (simplified: plus or minus 2 stops at borders).

## Adding to it

A new city: one entry in `GtfsFeedSources` (id and URL) plus its `gtfs-*` source, then rebuild `ro-city-transit`.
