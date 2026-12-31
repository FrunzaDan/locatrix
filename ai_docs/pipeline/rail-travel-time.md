# Train time to the capital and the county seat (ADR-0114)

Read when: you touch train time to the capital or the county seat.
Last verified: 2026-12-25, 1c49b69d

## What it is

Dataset `ro-rail-travel-time`: per UAT, in minutes, the shortest scheduled train trip of a day to Bucharest
(`train_minutes_to_capital`) and to its county's seat (`train_minutes_to_county_seat`), on the median Monday–Friday of the timetable
year. Scheduled, never live. Lower is better, no county or national value.

## Key files (`Locatrix.BusinessLogic/Countries/RO/`)

- `Sources/Infofer/RailTravelTimeBuilder.cs` (indicators, notes, reasons for no value), `RailTrips.cs` (the search, `Median`,
  `MinChangeSeconds`, `MaxTripSeconds`).
- `Geography/CountySeats.cs`: capital and seats from SIRUTA's `TIP`; throws unless there are 40 seats, one a county.
- Tests: `RailTripsTests`, `CountySeatsTests`. Texts: `Core/Localisation/ro/rail.json`. Concept `train-travel-time`.

## How it works

- Trains and places are those of `RailTimetableSource.ToArtifact`, the content of `timetables/<CC>.json`.
- `SameTrains` groups the dates on which the same trains run (the day before and after included); each group is computed once,
  the groups in parallel, each into its own slot.
- `RailPlaces.FindOnceAsync` finds the stations' places once a run for the same extract, positions and trains (sorted by id): travel
  time, traffic, timetables and tracks share it.
- `ShortestTo` is a profile connection scan: all rides between two stops, the last to leave first; per station the departures
  that lead to the destination, per train the earliest arrival by staying on it.
- A date's rides include the trains that started the day before and those of the next day.

- `MayLieElsewhere`: the `positionSuspect` stations nearer to their UAT's boundary than they are off plus 300 m. A value whose median
  changes without them carries the flag `station_place_doubtful` (shown beside it everywhere); the value stays (ADR-0114, 10).

## Report codes

`rail.travel-days`, `rail.travel-coverage` (values and reasons, with names), `rail.travel-slower` (an hour or more slower on the
median date than on the best: a line closed for part of the year), `rail.travel-doubtful-stations`, `rail.travel-doubtful-value`.

## Gotchas

- The 5 minutes for a change are also `MIN_CHANGE_SECONDS` in the web's `shared/timetable/train-reach.ts`: change both.
- Replacement buses are not trains, so a closure shows as a long way round (2026–27: Orșova, Reșița, Timișoara).
- București Sud and Titan Sud lie in Cernica by ANCPI: the line from Oltenița never reaches "Bucharest".
- 119 stations have a doubtful position, 74 of them may be in another UAT: 139 values are marked (2026–27), half of them only
  through the destination's station. The neighbour that may have lost a station has no mark.
