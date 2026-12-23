# God's Eye time (ADR-0074)

## What it is

Time on God's Eye: one timeline bar, an event feed, scheduled city transit on the trains' clock, and following a
vehicle. Never live: "scheduled, not live" wherever a vehicle or its time shows. Page: [gods-eye](gods-eye.md).

## Key files

- Pipeline `Sources/Gtfs/`: `GtfsTransit.cs`, `TransitStep.cs` (step `transit`, sets `CountryInfo.Transit`); records
  `Locatrix.Domain/Transit/`.
- Web `features/gods-eye/`: `transit/`, `timeline/`, `events/`, `follow/`, `timetable/` (`TimetableClock`).

## How it works

- Data: `transit/<CC>/index.json` (feeds with bbox, validity, credits) + one file per feed: routes, stops, calendars,
  `patterns` (route, headsign, stop indexes), `profiles` (seconds from each stop to the next, one fewer than stops) and
  `trips` `[pattern, profile, service, start]`, start in seconds from the service day's midnight. Packed by
  `TransitTrips.cs`, unpacked on load by `core/data/transit-feed.ts` (also reads a kept version 4 file, one list per
  trip). Blank station times are interpolated by stop order (owner) and reported; implausible trips (< 5 or > 150 km/h),
  `frequencies.txt` trips and expired feeds left out. Feeds without a stated licence credited "licence not stated".
- One clock: `TimetableClock` (date + seconds) for trains and transit; `tdate`/`ttime` written on pause. A link's `tdate` outside
  the timetable moves to its nearest day and says so once the file is loaded (`checkClockDate`).
- Transit (`transit=1`): a feed loads when its bbox first meets the view; vehicles on straight lines between stops;
  colours by mode, never the trains' violet or red.
- Timeline bar: sections Period, Scheduled clock, Live, one at a time.
- Event feed: an "Events" tab in the view summary: live events and dated overlay features in view, latest changelog.
- Follow: a train or vehicle card with next stop and stops; "Follow" centres the map each tick; stops when
  the reader moves the map (`follow-gestures.directive.ts`), on Close or another vehicle. The trains or transit off
  closes the card; the clock pauses only when both are off.

## Gotchas

- Bucharest metro: only trip ends are timed; stations between are interpolated; 185 M4 trips left out as implausible.
- The panels share the width by `.stage`'s `--lx-*` properties (`gods-eye.component.scss`), the timeline too; framing a
  place uses the same numbers (`panel-room.ts`): change them together. Too narrow for the bar between the panels, it
  takes a row of its own and the right column ends above it (`GodsEyePanels.timelineHeight`, measured). The phone's
  sheet has its height from `SHEET` there.
- Days and times of a timetable: `shared/timetable/timetable-days.ts`, shared with the place page.
