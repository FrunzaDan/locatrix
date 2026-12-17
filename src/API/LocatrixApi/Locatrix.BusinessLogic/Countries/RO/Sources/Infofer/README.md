# Infofer: rail timetables and stations

## What it is

The railway IT company's timetable XML (`trnIfSchema_v4`, 9 data.gov.ro packages) with station positions from an open
GTFS exporter. `TimetablesStep` (`--only timetables`) writes `timetables/<CC>.json`.

## Sources

- `infofer-timetables` - Informatica Feroviara via data.gov.ro - OGL-ROU-1.0; `infofer-timetables-ccby` - same -
  CC-BY-4.0 (licence per operator package); `gtfs-exporter-stations` - GTFS exporter (pinned commit) - MIT.

## Builds

Overlay `ro-rail-stations`, dataset `ro-rail-service`, the `timetables` step.

## Known source defects

- No publisher documentation. `Zile` bits 0-6 are Mon-Sun; a date runs when it is in a `CalendarTren` range and its
  bit is set.
- Bit 7 ("also on holidays"?) is not read: `timetables.holiday-bit` names the trains it would change.
  Bits 8, 9, 14 are unused.
- Every `Tip` is `Da`; another is left out (`rail.*`). `TipOprire` C and A are passenger stops; "Auto..." services
  are replacement buses (left out).
- `OraP` wraps to 0 after midnight, `OraS` can pass 86,400: a time over 12 h before the previous one gets a day added.
- Positions joined by station code; checked against railway km (12 suspect stretches, the 21 ends carry
  `positionSuspect`) and against OSM stations (`rail.position-osm`, report only, no OSM coordinate copied: 7
  misplaced ends, 2 junctions not in OSM).
- Operators without a current timetable are reported, never counted.

## Adding to it

A new operator: found through `RailStations.OrganisationUrl` and its licence; keep the day-bit rules.
