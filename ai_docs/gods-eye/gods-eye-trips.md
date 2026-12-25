# God's Eye: a trip by train and a station's day (ADR-0115)

Read when: you change the train trip planner or a station's day.
Last verified: 2026-12-25, 1c49b69d

## What it is

A planner between two stations (next trips, changes, drawn on the map) and, on a station's card, its first and last train, number
of departures and longest time without one. Published timetable only, never live. Card and reach of a station:
[gods-eye-stations](gods-eye-stations.md).

## Key files (`src/UI/src/app/`)

- `shared/timetable/connection-scan.ts`: the one scan, for `train-reach.ts` and `train-trips.ts` (`trainTrips`, `TRIP_HOURS`).
- `shared/timetable/station-day.ts` (`stationDay`, `dayUnderWay`, `DAY_START_HOUR`). Hand-made timetables for tests: `testing/timetable-builder.ts`.
- `features/gods-eye/trip/`: `gods-eye-trip.service.ts` (state, link, clock), `trip-map.ts` (layers),
  `near-stations.ts` (`NEAR_STATION_METRES`), `trip-rides/` (the trains of
  a way, also the reach's), `trip-station-field/` (type to find), `gods-eye-trip-entry.component.ts` (buttons that open it).
- `features/gods-eye/gods-eye-cards.service.ts`: one card at a time (area, trip, stop, vehicle); `CARD_PARAMS`, what a scene clears.
- `features/gods-eye/station/station-day/`. Browser test: `e2e/train-trip.spec.ts`, its times read by hand from the source's XML.

## How it works

- The scan reads the rides of the hours asked for in the order they leave. Per station and number of trains it keeps the labels no
  other label beats (leaves later, arrives earlier). `from` alone gives the reach; with `to` it keeps only what can still help.
- A trip is dropped when another leaves no earlier, arrives no later and has no more trains.
- "Leave after" searches 24 h ahead, "Arrive by" 24 h back; none found → the nearest within 7 days is offered as a button.
- The time is the page's clock (`TimetableClock`). "Later" and "Earlier" move it. While it plays, or a train of the trip is
  followed, the list and the link keep the time asked for.
- Follow from a card (trip, station, city stop): `GodsEyeFollow.followFrom(ref, prepare)` borrows the clock and the layer's switch;
  `clear()` gives them back unless the reader changed them. `askedClock()` is the time to list and to write in the link.
- A card's service calls `cards.register(...)` in its constructor and `cards.opening(...)` when it opens; cards never import each other.
- Other stations within 1,000 m in a straight line are named with a button that takes them; no walking is counted.
- Link: `tfrom`, `tto` (timetable codes), `tby=arrival`, `tdate`, `ttime`. An unknown code or `tby` gives a link notice.
- Map: solid along the tracks file's line where it has the leg, dashed straight elsewhere; `lineText` on the card says which.
- The trip's card stands over the station's, which is back when it closes; the reach's layers are hidden meanwhile.
- A station's day is 03:00–03:00; before 03:00 on the clock it is the day before's. Times past 86,400 and runs of the day before are handled in `timetable-days.ts`.

## Gotchas

- 5 minutes for a change, 24 hours and 03:00 are assumptions: the cards must keep saying them.
- Published times have seconds: 08:00:30 is shown as 08:00, but the 5 minutes count the seconds.
- A few trains have two numbers with the same times: each counts, and the card says so (`doubled`).
- Buses that replace trains ("Auto…" in the source) are left out of `timetables/<CC>.json` by the pipeline; both cards say so.
- A new parameter goes in `GodsEyeQuery`, the page's inputs and the stories' `KEPT` list, as `tby` did.
