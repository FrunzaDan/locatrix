# Products/TimetableStops: which places hold a timetable stop

`TimetableStopsStep` (`--only timetable-stops`, phase `TimetableStops`, after the timetable steps) reads each country's
published rail timetable (`timetables/<CC>.json`: stations by the place the timetable gives them) and city transit feeds
(`transit/<CC>/index.json` and each feed: stops placed in the UAT polygon their position lies in, `LowestLevelPlacing`)
and writes `timetable-stops/<CC>.json` (catalog `countries[].timetableStops`): per level, the places with at least one
stop and how many rail stations and city transit stops they hold. A county counts the stops of its UATs, a region
(by NUTS code) and the country those of their counties. The files are found through the timetable steps' own country
entries, so no path or country is named here. No source of its own: the timetable's and the feeds' credits carry over.

Used by God's Eye's dossier: "Show departures" (rail) is offered only where a rail station lies; if the file is
missing or fails to load, the button shows as before.

## Known defects

- Stops outside every UAT polygon (Oradea's stops in Hungary, stations abroad) are counted in the build report
  (`timetable-stops.unplaced`), not in any place.
