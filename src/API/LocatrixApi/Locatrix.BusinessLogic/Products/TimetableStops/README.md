# Products/TimetableStops: which places hold a timetable stop

`TimetableStopsStep` (`--only timetable-stops`) reads each country's published rail timetable and city transit feeds
and writes `timetable-stops/<CC>.json`: per level, the places with at least one stop and how many they hold. God's
Eye offers "Show departures" only where a rail station lies. The timetable's and the feeds' credits carry over.

## Known defects

- Stops outside every UAT polygon (Oradea's stops in Hungary, stations abroad) are counted in the build report
  (`timetable-stops.unplaced`), not in any place.
