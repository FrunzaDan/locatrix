# Infofer: rail timetables and stations

## What it is

The railway IT company's timetable XML (`trnIfSchema_v4`, 9 data.gov.ro packages) with station positions from an open
GTFS exporter. `TimetablesStep` (`--only timetables`) writes `timetables/<CC>.json`, `TimetableTracksStep`
(`timetable-tracks`, ADR-0110) the trains' tracks from `Sources/OsmRail`.

## Sources

- `infofer-timetables` - Informatica Feroviara via data.gov.ro - OGL-ROU-1.0; `infofer-timetables-ccby` - same -
  CC-BY-4.0 (licence per operator package); `gtfs-exporter-stations` - GTFS exporter (pinned commit) - MIT.

## Builds

Overlays `ro-rail-stations` and `ro-rail-traffic` (trains per line, ODbL), datasets `ro-rail-service` and
`ro-rail-travel-time` (ADR-0114: `RailTrips` on the trains of the published file, seats from `CountySeats`), the steps
`timetables` and `timetable-tracks` (ODbL). Tracks: `RailPlaces` (puts misplaced stations right) → `RailTracks` (route and
length check) → `RailTrackLegs` or `RailTraffic`.

## Known source defects

- No publisher documentation. `Zile` bits 0-6 are Mon-Sun; a date runs when it is in a `CalendarTren` range and its
  bit is set.
- Bit 7 ("also on holidays"?) is not read: `timetables.holiday-bit` names the trains it would change.
  Bits 8, 9, 14 are unused.
- Every `Tip` is `Da`; another is left out (`rail.*`). `TipOprire` C and A are passenger stops; "Auto..." services
  are replacement buses (left out).
- `OraP` wraps to 0 after midnight, `OraS` can pass 86,400: a time over 12 h before the previous one gets a day added.
- Positions joined by station code; checked against railway km (12 suspect stretches) and OSM (`rail.position-osm`). 108
  stations are 500 m to 6.6 km off along the line (`timetables.position-off`); with the ends of the suspect stretches 119
  carry `positionSuspect`; 74 may lie in another UAT and mark the train times that rest on them. No OSM coordinate is copied into the timetable or the stations overlay.
- Metres given to the wrong side of a halt (Brăneț, Vicov, Pănade…): both maps agree on the place, the leg has no track.
- Operators without a current timetable are reported, never counted.
- 2026-27: buses replace the trains Drobeta-Turnu Severin – Caransebeș from 2027-02-16, so train times from the south-west to
  Bucharest are the way round by Arad (`rail.travel-slower`). București Sud and Titan Sud lie in Cernica (ANCPI).

## Adding to it

A new operator: found through `RailStations.OrganisationUrl` and its licence; keep the day-bit rules.
