# ADR 0115: A trip between two stations, and a station's day, by the published timetable

- Status: accepted (owner asked for it, 2026-12-23); choices marked assumed
- Builds on: ADR-0051 (timetable), ADR-0074 (one clock), ADR-0110 (tracks), ADR-0113 (reach by train)

## Context

The map shows where trains take you from a station (ADR-0113), but not how to get from one station to another, nor whether there
is an early or a late train at all. Both answers are in the timetable the browser already has.

## Options

- A second search written for trips: two sets of rules for one timetable, which would drift apart.
- All trips between all pairs computed in the pipeline: 2.6 million pairs for every day and hour.
- **One scan of the timetable in the browser, for reach and for trips** (chosen): 24 ms on average for a day of trips (59 ms at most over 200 pairs, more on a busy machine).

## Decision

1. **One scan** (`connection-scan.ts`). It reads the rides in the order they leave and keeps, per station and number of trains, the
   ways that no other beats. Reach asks it for the earliest arrival; the planner also for the latest departure.
2. **A trip is listed unless another one leaves no earlier, arrives no later and has no more trains.** Of trips equal in all three,
   one is listed. "Later" and "Earlier" move on through the timetable by moving the page's one clock.
3. **24 hours are searched**, ahead for "leave after", back for "arrive by"; a trip lasts at most 24 hours (assumed). If there is
   none, the card says so and offers the nearest one within 7 days.
4. **A change needs at least 5 minutes** (assumed, as in ADR-0113), counted on the timetable's own times, which have seconds. No
   walking between stations, trains only, no prices or seats. The card says each of these.
5. **"Arrive by" is `tby=arrival` in the link**, beside `tfrom`, `tto`, `tdate` and `ttime`. The two stations are timetable codes.
6. **The trip on the map** runs solid along the track where the tracks file knows the stretch, dashed and straight elsewhere; the
   text says which. Changes have their own mark. No live position is ever shown.
7. **Following a train from a card borrows the clock and the trains' switch.** The clock goes to the minute the reader gets on. When
   the train's card closes, both are as they were, unless the reader changed them meanwhile (letting the clock run is not a
   change). Until then the list, the station's day and the link keep the time that was asked for.
8. **A station's day runs from 03:00 to 03:00** (assumed): a train at 00:20 is the evening's last, not the morning's first. One
   constant (`DAY_START_HOUR`), said on the card. Before 03:00 the card shows the day still under way, which began the date before. Departures only; the longest gap is between two of them, not before the first.
9. **Every published train number counts.** A few trains have two numbers with the same times; we do not guess that they are one
   train, and the card says so where it happens. Buses that replace trains are not in our timetable, and the card says that too.
10. **A station within 1,000 m in a straight line (assumed) is named beside the one chosen, with a button that takes it instead**, at
    both ends. The way there is never counted in a trip. A station whose position is in doubt is not named and names none.
11. **One ticket may not cover trains of two operators.** Trips mix operators, and the card says this in the indicator's words.
12. **One card at a time on the right** (`GodsEyeCards`): area, trip, city stop or followed vehicle. The one that opens closes the
    others; a chosen place, coordinates typed or a scene closes them all.

## Consequences

- The reach did not change: 800 station and time pairs on the 2026–27 timetable gave the same stations, times and trains as before.
- The planner agrees with a separate, slower search on 200 random pairs (1,254 trips).
- A trip that needs more than 24 hours is not found. A walk between two stations is never part of a trip; point 10 only names the other station.
- Where a line is closed and buses run instead, the card can say "no train" although a ticket exists: it sends to the operator.
