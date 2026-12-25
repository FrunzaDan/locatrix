# God's Eye: city stops and their departures (ADR-0116)

Read when: you change city stops and their departures.
Last verified: 2026-12-25, 1c49b69d

## What it is

With the scheduled city transit on and the map close enough, the stops of the cities in view are rings on the map. A chosen stop opens
a card: its lines, the next departures from the clock's date and time, the other poles of the same name. From the published timetables
only (`transit/<CC>/<feed>.json`), never live. Clock, vehicles, follow: [gods-eye-time](gods-eye-time.md). Feeds:
[Gtfs](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Gtfs/README.md).

## Key files

- Pipeline: `Sources/Gtfs/GtfsTransit.cs` (kinds of time, `LeftOut`), `TransitTrips.cs` (packing), `Domain/Transit/TransitModels.cs`.
- Web, `src/UI/src/app/`: `core/data/transit-feed.ts` (reads the file), `features/gods-eye/transit/stop/`:
  `stop-board.ts` (pure: departures, a line's day, poles, search), `stop-map.ts` (layers, `STOPS_ZOOM`), `gods-eye-stop.service.ts`
  (state, link, following), `gods-eye-stop.component.*` (the card), `stop-finder.component.ts` (by name).

## How it works

- File: `timeKinds` are strings with a letter per stop (`g` given, `a` approximate by the feed, `i` worked out by us), `profileTimeKinds`
  picks one per profile. Absent: all given. `stops[].id` is the feed's `stop_id`, `leftOut` the lines with trips not in the file; the
  stops only those serve are last in `stops`. `linesByStop` marks a line `withoutTimes` where the file has no trip of it from there.
- Board: `nextStopDepartures` asks the clock's day from its minute, then up to 7 days. A time past 86,400 belongs to a run of the day
  before, whose services are asked. A stop's calls are found by one pass over the trips and kept with the feed. Past the feed's last day
  the card says that the timetable ends (`endsText`, `none`).
- A row calls `followDeparture`: `GodsEyeFollow.followFrom` moves the clock to the trip's start if it has not left yet, and puts it back
  when the vehicle's card closes. The stop stays chosen, so its card is back then. `GodsEyeCards` keeps it to one card at a time.
- Link: `stop=<feed id>/<stop id>` (cut at the first slash: ids can have more). It switches the transit on (`GodsEyeTransit.wantCity` loads
  the file wherever the map is) and goes to the stop when the link has no view. Unknown: a link notice.
- Layers: `transit-stops` and `transit-stop-chosen`, below the vehicles, made again only when the cities in view change.
- Without the map: `lx-stop-finder`, in the layer panel and above the vehicles' table, searches the cities in view and says
  which it could not search (loading, failed, a file without stop ids, none in view).
- On a phone the timeline bar has no date and time, so the card sets them itself: only the days the railway timetable has too, as
  `TimetableClock.date` keeps to those (`dates`).

## Speed (Bucharest, 4,290 stops, 66,173 trips; Node on the development machine)

The lines of all stops and the layer's points 32 ms once per file, then 8 ms; a stop's first board 2 ms (median of 300 stops, 95% under
11 ms), then 1–2 ms.

## Gotchas

- "About" (`transit/time-kinds.ts`) must stay on every time that is not `g`: the trip's start and the followed vehicle's card too.
- "Time may be wrong": `hasLongGap` (`time-kinds.ts`) marks every departure of a trip with a step over `LONG_GAP_SECONDS` (3 h, the
  pipeline's `LongGapSeconds` in `GtfsTransit.cs`: change both), and the vehicle's card. Published times stay as they are.
- Never list a trip at its last stop, and never print `leftOut` lines as if they had no trips.
- 03:00 (`DAY_START_SECONDS`), 2 h around it for a night line (`NIGHT_GAP_SECONDS`) and 300 m (`NEARBY_METRES`) are assumptions: the card
  must keep saying them.
- Checked against the raw feeds (2026-12-23): 1,840 random stops, dates and times over all 29 feeds, 21,368 departures, no difference.
