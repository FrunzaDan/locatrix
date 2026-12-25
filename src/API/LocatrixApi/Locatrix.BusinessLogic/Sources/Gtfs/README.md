# Sources/Gtfs: static GTFS city transit

`GtfsStaticBuilder` counts stops, routes and weekday departures per UAT (kind `gtfs-static`). The `transit` step
(`TransitStep`, `--only transit`, ADR-0074) publishes each feed's scheduled trips for God's Eye:
`transit/<CC>/<feed>.json` and `transit/<CC>/index.json`. `TransitTrips` packs the trips: stops shared as `patterns`,
times as `profiles`, a trip is `[pattern, profile, service, start]`, in the order the feed was read. A feed that cannot be read is an error and keeps its
previous file.

A call without a time is interpolated by stop order (`transit.interpolated`, `transit.interpolated-unmarked`). Left
out, each a `transit.*` issue: implausible speed, blank first or last time, decreasing times, unknown routes or
services, no service date, `frequencies.txt` trips, fewer than two placed stops.

For the stops' departures (ADR-0116, [gods-eye-city-stops](../../../../../../ai_docs/gods-eye/gods-eye-city-stops.md)) the file also says which times
the feed does not give exactly (`timeKinds`, a letter per stop: `g` given, `a` marked `timepoint=0`, `i` interpolated; `profileTimeKinds`
picks one per profile), each stop's `stop_id` and `platform_code`, and in `leftOut` the lines whose trips are missing (by headway, or
impossible times). Stops only such trips serve are kept, after the others. `GtfsTransitDefects` words the issues.

`TransitShapes` puts the stops on the line each trip takes (`shapes.txt`, ADR-0111; `TransitLine` measures and simplifies
it): by `shape_dist_traveled` when complete and right, else the nearest passes in the stops' order. The file has each line
once (`shapes`), a pattern its `shape` and `along`. Refused, reported, drawn straight: `transit.shape-far` (over 100 m from
a stop), `-order` (stops out of order, or the line runs the other way), `-too-long` (over 150 km/h), `-missing`, `-unusable`;
`transit.shape-none` counts trips without one, `transit.shapes` says how many are drawn on theirs. A `shapes.txt` that
cannot be read (`transit.shapes-unreadable`) costs only the lines.

## Sources

Each feed has its licence in the spec file: TPBI (Bucharest), external.gtfs.ro, gtfs.opendev.ro or operators' sites,
and community feeds from OpenStreetMap. Licence not stated for all but two: recorded as such and drawn on the owner's
decision (ADR-0074; dropped if a publisher objects). TPBI, an association of public authorities, adds "public
information, reusable with credit (Law 179/2022)"; company-hosted feeds do not.

| Source id | Operator | Host | Licence |
|---|---|---|---|
| `gtfs-ro-sibiu` | Tursib | tursib.ro | not stated |
| `gtfs-ro-timisoara` | STPT (SMTT) | smtt.ro | not stated |
| `gtfs-ro-brasov` | RATBV (unofficial, osm2gtfs) | github.com/szjozsef/osm2gtfs | ODbL 1.0 (OpenStreetMap; share-alike) |
| `gtfs-ro-galati-transurb` | Transurb Galați (unofficial) | codeberg.org/rapiteanu/public-transport | CC BY 4.0 + OpenStreetMap ODbL |
| `gtfs-ro-resita`, `-botosani`, `-buzau`, `-ploiesti`, `-targoviste`, `-suceava`, `-ramnicu-sarat`, `-odorheiu-secuiesc` | TUR, Eltrans, Transbus, TCE, SPM, TPL, TUC, Urbana | gtfs.opendev.ro | not stated |

## Builds

`ro-city-transit` and its ratio `ro-city-transit-per-1000`; the `transit` step.

## Known source defects

- Ploiești's calendar runs 2024-07-01 to 2080-12-31. A calendar over ten years is averaged over a clipped window
  (`gtfs.calendar-clipped`).
- TPBI metro: almost all trips time only the ends, so stations between are interpolated; some M4 trips are left out
  (implausible speed) and some kept ones are still odd.
- Frequency-based trips (Cluj, Sinaia, Suceava) and one-call trips (Bistrița, Zalău, Dej, Oradea) are left out.
  Suceava: some trips run on no date; three stops have no others, so they are not in the file.
- Shapes (2026-12-23): Buzău's stops are out of order on 21 of its lines (route 4's two run the wrong way round) and far
  from 15 more; Sinaia's lines miss a stop on 9; Târgoviște, Ploiești, Cluj and TPBI have a few far stops; Bistrița, Zalău and
  Arad give two minutes to runs of many kilometres. Reșița, Tulcea, Târgoviște, Sinaia, TPBI: some trips name no shape.
- 1,953 trips of 11 feeds (Bistrița 1,090, Oradea 158, Constanța 149, Craiova 115, Arad 114, Dej 103, …) take over three hours from
  one stop to the next (05:55, then 23:25): kept as published, `transit.trip-long-gap`.
- Timișoara marks nearly every time but a trip's first as approximate (188,883 of 203,826 calls). Several feeds list a trip twice
  (Bistrița 804, Craiova 187, Focșani 173): the board shows it once.
- Oradea has 14 stops in Hungary (`geo.outside`).
- Calendars ending in 2026 (Sinaia, Transbus Buzău, Odorheiu Secuiesc, Galați Transurb): afterwards `gtfs.expired`,
  left out.
- Calendars that start years back (Sibiu 2023, Transbus 2019) are averaged over the whole span.
- `boundaries-lau.geojson` is simplified (±2 stops at borders); hand checks need ANCPI's full polygons.

## Adding to it

A new city: one feed in the spec file (source, licence, URL); rebuild `ro-city-transit` and `transit`.
