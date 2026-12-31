# God's Eye time (ADR-0074)

Read when: you change God's Eye's timeline, event feed, transit clock or following a vehicle.
Last verified: 2026-12-28, 2b2a11c8 and the uncommitted work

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
- One clock: `TimetableClock` (date + seconds) for trains and transit; `tdate`/`ttime` written on pause, and so is `view` while
  a vehicle is followed (`GodsEyeUrl.writeState`); another change meanwhile writes them too. A link's `tdate` outside
  the timetable moves to its nearest day and says so once the file is loaded (`checkClockDate`).
- A clock step covers at most 1.5 s of real time, so a hidden tab goes on where it was. `refreshNow` sets "now" again when a list of
  departures opens; `chooseDate` takes only whole dates within the timetable.
- Outside a city feed's validity nothing runs, whatever its calendars say (Ploiești's run to 2080).
- "Play the whole day" (ADR-0137, `timetable/train-day/`): ×900 from 00:00 to the end of the date, `play(speed, true)`: at most 15
  steps a second. By the hour under reduced motion. Ready but not playing: `/gods-eye?trains=1`.
- Who moves the clock for a while (a card's followed vehicle, the whole day) borrows it: `follow/clock-loan.ts`, one borrower at a
  time, put back at the end unless the reader has changed it.
- The stops and their departures: [gods-eye-city-stops](gods-eye-city-stops.md).
- Transit (`transit=1`): a feed loads when its bbox first meets the view; colours by mode, never the trains' violet or red.
- City vehicles run on the feed's own `shapes.txt` (ADR-0111): `TransitShapes.cs` finds each stop's metres along the line and
  refuses one that does not fit (`transit.shape-*`: straight lines then); file fields `shapes`, `patterns[].shape` and
  `along`; web `transit-ways.ts` on `along-line.ts`, dashed lines rebuilt only when `segmentsKey` changes.
- Trains run on the railway (ADR-0110): `timetables/<CC>.tracks.json` (lines from OpenStreetMap, ODbL) is read once the
  trains are first switched on, after the timetable; without it, or made for another `timetable` version, on straight lines.
  `rail-tracks.ts` finds a train's way per leg (its own variant, else the usual one, either direction); `along-line.ts`
  measures any line once and gives the point and direction at a distance (city shapes too).
- Even speed from one timed point to the next: the stops, and `passes` (stations passed) where the leg's `via` has them.
  At a stop the train is where its track ends (`stopPoint`), and a straight line starts there too: the source has some
  stations kilometres off. The station's own position only counts where no track is known on either side. Tracks that end
  some metres apart are joined during the stay, so a train never jumps.
- Dashed lines (`trainSegments`): one per track however many trains are on it, rebuilt only when `segmentsKey` changes, not
  every tick. The trail follows a stop's `track`. `TimetableClock.sources` credits timetable, stations and tracks, wherever
  the page lists sources.
- Vehicles carry `bearing`: along the line they are on (a train's turns with the track); null at a stop. A direction from the
  timetable, never a live heading. Icons: trains from zoom 7, city vehicles by mode (`modeIcons`) from zoom 11; a mode
  without one stays a dot. One icon object per index, so a clock tick only sets new data.
- Vehicle card: the marker on the line of stops takes its place from the map's (`shareOfWay`: the share of the track, else
  the drawn position); none when the map cannot place the vehicle. It glides only while the clock is paused.
- Timeline bar: sections Period, Scheduled clock, Live, one at a time.
- Event feed: an "Events" tab in the view summary: live events and dated overlay features in view, latest changelog.
- Follow: a train or vehicle card with next stop and stops; "Follow" centres the map each tick; stops when
  the reader moves the map (`follow-gestures.directive.ts`), on Close or another vehicle. The trains or transit off
  closes the card; the clock pauses only when both are off.
- On a narrow screen the card stands where the timeline does, so it has the clock's play button and the vehicle is centred above it.

## Gotchas

- Bucharest metro: only trip ends are timed; stations between are interpolated; 185 M4 trips left out as implausible.
- The panels share the width by `.stage`'s `--lx-*` properties (`gods-eye.component.scss`), the timeline too; framing a
  place uses the same numbers (`panel-room.ts`): change them together. Too narrow for the bar between the panels, it
  takes a row of its own and the right column ends above it (`GodsEyePanels.timelineHeight`, measured). The phone's
  sheet has its height from `SHEET` there.
- Days and times of a timetable: `shared/timetable/timetable-days.ts`, shared with the place page.
