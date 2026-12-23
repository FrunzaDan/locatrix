# ADR 0116: A city stop's departures, from the published timetable, with doubtful times marked

- Status: accepted (owner asked for it, 2026-12-23); choices marked assumed. Confirmed by the owner, 2026-12-23: trips with a
  probably wrong time are listed and marked
- Builds on: ADR-0070 (additive contract), ADR-0074 (city transit, one clock), ADR-0109 (icons), ADR-0111 (routes)

## Context

The city transit files know when every vehicle calls at every stop, but no stop was drawn and none had a board. The files also hid
something: 23,904 calls of the Bucharest metro have no time in the feed (the pipeline works one out for the map), and Timișoara marks
188,883 of its 203,826 calls as approximate (`timepoint=0`). A board that prints those as published times invents numbers.

## Options

- Leave the doubtful times out: almost the whole metro would have no departures.
- Write a mark on every call: simple, but the files repeat 1.4 million of them.
- **A mark per profile of times, and a word on the row** (chosen): +3% over all feeds (1.59 → 1.64 MB gzipped, Bucharest 512 → 526 kB).

## Decision

1. **Three kinds of time**: given, given but approximate by the feed, worked out by us (`timeKinds`, `profileTimeKinds`; absent: all
   given). The board says "about 08:12" for the last two, and one sentence says why.
2. **The feed's own `stop_id` names a stop** (`stops[].id`), so a link keeps working after a rebuild while the feed keeps its ids. The
   platform is added where a feed has one. `stop_code` is not: it repeats the id or is empty.
3. **What is missing is said**: `leftOut` lists the lines whose trips are not in the file, because the feed gives only how often they
   run, or impossible times. The card names them at their stops. A stop that only such trips serve is in the file too, after the others
   (7 stops: the airport of Cluj, the lifts of Sinaia); its card says that we have no times. A stop whose trips run on no date at all is not.
4. **A departure is a trip that goes on from here.** None at a trip's last stop. The same line, destination and minute listed twice by a
   feed is one departure. A trip of the day before counts after midnight, by that day's services. Lines that only end here are named as such.
5. **A line's day runs from 03:00 to 03:00** (assumed; as the railway stations' day), so its last trips after midnight belong to the evening.
   A line with departures at most **2 hours** apart around 03:00 (assumed) runs through the night: it gets no first or last departure on that
   side, and the card says the rule. On 29 December 2026 (29 feeds, in Bucharest every fifth stop) the
   night lines left at most an hour there, nearly all others more than four.
6. **Other poles are those with the same name within 300 m in a straight line** (assumed): 97% of the 8,109 stops that share a name have one
   that near. The card says the distance. Poles are not joined into one stop: each has its own departures.
7. **Stops are drawn from zoom 14, as rings in a neutral grey** (assumed). In the centre of Bucharest a wide window then has about 320, a third of
   them touching; a zoom further out about 1,000, two thirds touching. Before that the panel says to zoom in, and finds a stop by name.
8. **The stops of OpenStreetMap stay another layer.** They have no times, and joining the two by name and distance would be a guess.
9. **A time that is probably wrong is shown as published, and marked.** When a trip takes over three hours from one stop to the next (assumed
   limit, the same as the build report's), its rows say "time may be wrong", and a sentence says why and to check with the operator. Nothing
   tells which side of the jump is wrong, so every stop of the trip is marked, and a line's first or last departure that rests on one. The card
   of the followed vehicle says the same.
10. **The end of a timetable is said.** The board looks 7 days ahead; when that runs past the feed's last day, the card says that the
    timetable ends on that date, not that nothing runs.
11. **The clock is shared with the trains, so it keeps to the railway timetable's days.** On a phone the card's date field takes only the days both
    have, and says so. A clock of its own for the cities would need a second one on the timeline.
12. **Following a vehicle borrows the clock**: when its card closes, the clock is as it was, unless the reader moved it (`GodsEyeFollow.followFrom`).

## Consequences

- Our interpolation takes every stop between two timed ones as equally long; a real train can be a minute or two away from it.
- 1,953 trips of 11 feeds take over three hours for one step (05:55, then 23:25). They are kept as published and
  marked on the board and the vehicle's card (decision 9); the build report counts them (`transit.trip-long-gap`). The map still
  draws them, without a mark. Leaving them out would change the map's numbers: the owner's to decide.
- A file built before this has no stop ids: its vehicles are drawn, its stops are not.
