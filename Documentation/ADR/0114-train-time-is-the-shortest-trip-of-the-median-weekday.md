# ADR 0114: Train time is the shortest trip of the median weekday

- Status: accepted (owner asked for it, 2026-12-23); choices marked assumed. Confirmed by the owner, 2026-12-23: doubtful times stay in
  ranks, stations inside the capital's boundary only, no replacement buses, not in Links found
- Builds on: ADR-0051 (timetable), ADR-0113 (change time, less is better), ADR-0097 (directions), ADR-0102 (no figure known wrong)

## Context

"How long does the train take to Bucharest, and to the county seat?" has no published answer. The timetable has it, but as many
answers as there are departures and days: 260 Mondays to Fridays with 118 different sets of trains (the days around them included).

## Options

- One chosen date: simple, but the value depends on the day somebody picked, and on works on a line.
- The average over the dates: no trip in the timetable takes that long, and a day without a trip has no number to average.
- Departures at a fixed hour, the wait included: mixes how often trains run (`ro-rail-service` has that) with how long they take.
- **The shortest trip of each day, and of the days the median** (chosen).

## Decision

1. **A day's time is its shortest trip**: from departing any station of the municipality to arriving at any station of the
   destination, changes and waits on the way included, the wait for the first train not (assumed, G1).
2. **The value is the median Monday–Friday of the timetable's validity.** A day without a trip counts as longer than any other; of
   two middle days the shorter is taken. So it is always a real trip's time and does not depend on the day of the build (assumed, G1).
3. **Assumed for a trip**: at least 5 minutes for a change, at the same station (the web app's `MIN_CHANGE_SECONDS`); staying on a train
   is no change; no walking between stations; it starts on the date, may pass midnight and lasts at most 24 hours. The notes say so.
4. **The trains and stations are those of `timetables/<CC>.json`**, so a reader finds every trip on the map. Replacement buses are not
   trains: during a closure the trip is the way round.
5. **Destinations come from SIRUTA** (type 1 or 5 a county seat, 9 Bucharest), never from a list in the code. The register names no seat
   in Ilfov, so its municipalities have no time to one; Bucharest is not put there by hand (assumed, G2).
6. **No value, never 0**: no station, no trip on the median day, the destination itself. The build report counts each reason; the
   dataset's notes name the places that have a station and no trip.
7. **Municipalities only** (assumed, G2). A time cannot be summed, and an average over municipalities would leave out those without trains.
8. **Less is better**, as for distances (ADR-0113, 5).
9. **The time to the capital is not tested for Links found** (assumed, G8). It says mostly where in the country a place is, so it goes with
   whatever differs between regions: the four links it gave were with religions, and inside counties they pointed one way as often as the
   other. The time to the county seat is tested as any other rate.
10. **A value that rests on a doubtful station is marked, not changed or left out** (flag `station_place_doubtful`). 119 stations have a
   doubtful position (`positionSuspect`, ADR-0110), and a station in the wrong municipality gives it a time that belongs to its neighbour.
   A value is marked when the median without the doubtful stations, of the place or of the destination, is not the same. A station is
   left out of the doubt when it lies farther inside its municipality than its position is off plus 300 m (`RailPlaces.SamePlaceMetres`):
   wherever it stands, the municipality is the same. The distance is that of `timetables.position-off`, 0 where OpenStreetMap has the
   station at the same place; where neither is known, the doubt stays (the 300 m are assumed). 74 of the 119 stay in doubt.

## Consequences

- A place with one fast train a day looks as near as one with twenty: read it beside the train calls per weekday.
- 2026–27: the line Drobeta-Turnu Severin – Caransebeș has buses instead of trains from 16 February 2027, more than half of the dates.
  Orșova is 1,257 minutes from Bucharest (374 before); 75 places are an hour or more slower than on their best dates.
- The boundary decides: the line from Oltenița ends at Titan Sud, 125 m outside Bucharest by ANCPI, so its places have no time to the capital.
- 2026–27: 139 of 1,788 values are marked (62 to the capital, 77 to a county seat, 111 municipalities), half of them only because of the
  destination's station: Depoul București Triaj, Dezmir (Cluj-Napoca), Azomureș (Târgu Mureș). Slatina and Gheorgheni lie well inside and are not.
- Marked values are still ranked and compared: Chitila stays first with 2 minutes. The place that lost its station to a neighbour has no
  mark, for it has no value or a longer one. No position is taken from OpenStreetMap, only the answer whether the municipality is sure.
- The step scans the timetable backwards from 41 destinations for each set of trains: about 50 seconds with the check of the positions.
