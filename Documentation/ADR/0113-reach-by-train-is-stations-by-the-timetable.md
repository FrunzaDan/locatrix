# ADR 0113: Reach by train is a set of stations, by the published timetable

- Status: accepted (owner asked for it, 2026-12-23)
- Builds on: ADR-0051 (timetable), ADR-0074 (one clock), ADR-0095 (colour standard), ADR-0109 (icons)

## Context

The timetable says when every train calls at every station. From it the map can answer "where can I get from here by train in
one, two or three hours?". Such maps are usually drawn as areas, which needs walking and road times that no source we use gives.

## Options

- Areas around the stations with an assumed walking speed: looks precise, invents most of what it shows.
- Travel times computed in the pipeline for every station, day and hour: far too many files.
- **Computed in the browser for one station and time, on request** (chosen): about 2 ms on the full timetable.

## Decision

1. **Stations, never areas.** No walking between stations, no road. The panel says so.
2. **The hours count from the clock's time, the wait for the first train included**: "within 1 hour of 08:00" is there by 09:00.
3. **A change needs at least 5 minutes.** This is our assumption, not a published figure: one constant (`MIN_CHANGE_SECONDS`), and
   the panel says that we assume it. Staying on a train is no change.
4. **The way shown is the one that arrives first**; of those, the one with the fewest trains.
5. **Sooner is greener: dark green, light green, yellow.** Less time is better, as the catalog already has it for distances. Never
   red: no cited limit says that three hours are too long (ADR-0095). Words, times and the legend carry the same.
6. **Scheduled, not live, and not a promise**: a late train can break a change. Trains of the day before that still run after
   midnight count.
7. **It belongs to the station's card**: the legend is there, so without the card the colours are not on the map. A station without
   a position is listed as "not on the map" and counted.
8. **One list of trains**: the station's board and "Show departures" of a place use the same rows and functions.

## Consequences

- Two stations of a city are not joined: whoever arrives at one must choose the other to go on from it.
- An interchange that takes longer than 5 minutes makes a way too good; one that takes less hides a way.
- The way is drawn as straight lines between stops, and says so.
