# God's Eye time (wave B, ADR-0074)

## What it is

Time on God's Eye after gods-eye-view, without its graphics: one timeline bar, an event feed, scheduled city buses
and trams on the trains' clock, and following a scheduled vehicle. Never live: "scheduled, not live" wherever a vehicle
or its time shows. Console readouts: [gods-eye-console](gods-eye-console.md); page: [gods-eye](gods-eye.md).

## Key files

- Pipeline `Sources/Gtfs/`: `GtfsTransit.cs` (reader), `TransitStep.cs` (step `transit`, phase Timetables,
  `ICountryFileStep` setting `CountryInfo.Transit`). Records `Locatrix.Domain/Transit/TransitModels.cs`; schemas
  `transit-index`, `transit-feed`.
- Web `features/gods-eye/`: `transit/` (`transit-schedule.ts` dates, positions, 15-min slot index; `transit-map.ts`
  layers `transit-vehicles`, `transit-segments`, `ScheduledVehicle`; service, panel, table), `timeline/`
  (`timeline.ts`, `lx-gods-eye-timeline`), `events/` (`events.ts`, `lx-gods-eye-events`), `follow/`
  (`vehicle-progress.ts`, `GodsEyeFollow`, `lx-gods-eye-vehicle-card`), `timetable/scheduled-vehicle.ts`.

## How it works

- **Data:** `transit/<CC>/index.json` (feeds with bbox, validity, counts, modes, credits) and one
  `transit/<CC>/<feed>.json` per feed (routes, stops with positions, services as calendars ± dates, trips as stop
  indexes + one time per stop, seconds from midnight of the service date, past 86,400 after midnight). 28 feeds,
  173,104 trips, 46.5 MB raw / 4.75 MB gzip (TPBI 20.6 MB / 2.07 MB). Blank station times are interpolated by stop
  order between the timed calls around them (`timepoint=0` or not: owner, 2026-12-08) and reported. Left out and
  reported: a blank first or last time, unmarked blanks giving an impossible average speed (< 5 or > 150 km/h),
  `frequencies.txt` trips, trips with fewer than 2 stops or no service day;
  expired feeds dropped (`gtfs.expired`). 26 feeds credited "licence not stated" (owner, ADR-0074).
- **One clock:** `TimetableClock` (root) holds date and seconds for trains and transit; `play(speed)` (rAF, or once a
  second when `stepped` under reduced motion), `pause()`, `advance()`. `tdate`/`ttime` are frozen in the link while
  playing and written on pause; transit writes them itself when the trains are off.
- **Transit:** `transit=1`; the index loads once, a feed file the first time its bbox meets the view (kept), drawn
  only while in view. Per tick: running trips from the slot index (the date's own + the previous date's past 24:00),
  straight line between two consecutive stops. 50k synthetic trips: 0.73 ms per tick (1.42 ms with features).
  Colours by mode (categorical slots, never the trains' violet or red); dashed segments only with ≤ 150 in view.
- **Timeline bar** (bottom of the map, above the status strip): sections Period, Scheduled clock (date, 24 h slider,
  Now, Play ×60 / ×300) and Live (window, History | Now), shown when they apply, one at a time (`sessionStorage`
  `lx-gods-eye-timeline`); the fill's period appearing alone never takes the bar from a clock or live section open or
  remembered (a link's live layer loads before or after the indicator; `openSection`). These controls moved out of the panel; the panel keeps the Period select and the switches.
  Announces the clock's start and stop and the period on pause only (`announceEachPeriod=false`).
- **Event feed:** an "Events" tab in the view summary (`lx-gods-eye-summary-tab`): live events and dated features of
  overlays shown by year, in view, newest first, 50 then "Show more"; tiled dated layers "not listed (map tiles)"; the
  latest 10 changelog entries (loaded when the tab opens). A click selects the feature or frames a live event.
- **Follow:** train points and transit vehicles are clickable (`GodsEyeFollow.owns`); the card shows where the
  timetable puts it, next stop, all stops, source; "Follow" centres the map each clock change (first an eased flight
  unless reduced motion); a dashed trail through the stops passed. It stops on a drag or zoom away (`currentView`
  outside the last centred positions), Close, Follow off or another vehicle; "Not running at this time" keeps the card.

## Gotchas

- Bucharest metro: TPBI times only the ends of its metro trips (`timepoint` empty); the stations between are
  interpolated (2,620 trips, `transit.interpolated-unmarked`). 185 M4 trips have impossible timed ends in the feed
  (1 min or 10 h for the line) and are left out (`transit.trip-implausible-speed`); 48 kept M4 trips are still odd
  (5–15 or 80–112 km/h). M1, M2, M3, M5 run at 17–43 km/h.
- Feed calendars end late Dec 2026 / early Jan 2027: the step then drops them until the publishers renew.
- The timeline's offsets (`right: 428px`, left by panel) follow today's panel widths; change them together.
- `countsInView` recounts the moving transit layer on every tick (not measured with real data).
