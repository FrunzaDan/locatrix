# God's Eye time (ADR-0074)

## What it is

Time on God's Eye: one timeline bar, an event feed, scheduled city transit on the trains' clock, and following a
vehicle. Never live: "scheduled, not live" wherever a vehicle or its time shows. Page: [gods-eye](gods-eye.md).

## Key files

- Pipeline `Sources/Gtfs/`: `GtfsTransit.cs`, `TransitStep.cs` (step `transit`, sets `CountryInfo.Transit`); records
  `Locatrix.Domain/Transit/`.
- Web `features/gods-eye/`: `transit/`, `timeline/`, `events/`, `follow/`, `timetable/` (`TimetableClock`).

## How it works

- Data: `transit/<CC>/index.json` (feeds with bbox, validity, credits) + one file per feed (routes, stops, calendars,
  trips as stop indexes + times in seconds from the service day's midnight). Blank station times are interpolated by
  stop order (owner, 2026-12-08) and reported; implausible trips (< 5 or > 150 km/h), `frequencies.txt` trips and
  expired feeds left out. Feeds without a stated licence credited "licence not stated".
- One clock: `TimetableClock` (date + seconds) for trains and transit; `tdate`/`ttime` written on pause.
- Transit (`transit=1`): a feed loads when its bbox first meets the view; vehicles on straight lines between stops;
  colours by mode, never the trains' violet or red.
- Timeline bar: sections Period, Scheduled clock, Live, one at a time.
- Event feed: an "Events" tab in the view summary: live events and dated overlay features in view, latest changelog.
- Follow: a train or vehicle card with next stop and stops; "Follow" centres the map each tick; stops on drag,
  Close or another vehicle.

## Gotchas

- Bucharest metro: only trip ends are timed; stations between are interpolated; 185 M4 trips left out as implausible.
- Feed calendars end late Dec 2026 / early Jan 2027: the step drops them until publishers renew.
- The timeline's offsets follow today's panel widths; change them together.
