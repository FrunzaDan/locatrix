# Infofer: rail timetables and stations

## What it is

The railway IT company's timetable XML (`trnIfSchema_v4`, 9 data.gov.ro packages) with station positions joined from an
open GTFS exporter. `RailTimetableSource` and `RailTimetable` read it; `TimetablesStep` writes `timetables/<CC>.json`
(1,912 trains, 27,700 stops, 1,630 stations, 276 KB gzip) with its own code hash; `RailStationsOverlayBuilder` and
`RailPerUatBuilder` publish stations and trains per UAT.

## Sources

- `infofer-timetables` - Informatica Feroviara via data.gov.ro - OGL-ROU-1.0; `infofer-timetables-ccby` - same - CC-BY-4.0
  (licence read per operator package); `gtfs-exporter-stations` - MIT GTFS exporter (pinned commit) - MIT.

## Builds

Overlay `ro-rail-stations`, dataset `ro-rail-service` and the step `timetables` (`--only timetables`).

## Known source defects

- No publisher documentation. `Zile` bits 0-6 are Mon-Sun; a date runs when it is in a `CalendarTren` range and its bit
  is set. Proven by data: ranges cut out exactly the holidays whose bit is set (R 2201 Mon-Sat, R 2083 Mon-Fri+Sun), so a
  one-day entry without its bit is a leftover, not a run.
- Every `Tip` is `Da`; a train with another is left out (the reader's `rail.*` issues; suspect positions add one Info
  count, `timetables.position-marked`).
- Bit 7 ("also on holidays"?) is not read, assumed: `timetables.holiday-bit` (Info) names the trains it would change (3
  in 2026-27). Bits 8, 9, 14 are unused.
- `TipOprire` C and A are passenger stops; "Auto..." services are replacement buses (left out).
- Times: `OraP` (departure) wraps to 0 after midnight, `OraS` (arrival) can pass 86,400; `RailTimetable.Unwrap` adds a
  day to a time over 12 h before the previous one. `RailTrain.Stops` keeps repeated calls.
- Positions: joined by station code from the exporter's `stops.geojson`; checked against railway km (12 suspect
  stretches, a warning; the 21 ends carry `positionSuspect`) and against OSM `railway=station|halt`
  (`rail.position-osm`, report only, no OSM coordinate copied: 7 misplaced ends, 2 junctions not in OSM).
- Operators without a current timetable are reported, never counted. "Per weekday" = share of the 260 Mon-Fri dates a
  train runs, summed over trains.

## Adding to it

A new operator: its package is found through `RailStations.OrganisationUrl` and its licence; keep the day-bit rules above.
