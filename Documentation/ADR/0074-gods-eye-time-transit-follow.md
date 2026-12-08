# ADR-0074: God's Eye time: one timeline, an event feed, scheduled city transit, following a vehicle

**Status:** Proposed (wave B, 2026-12-07; owner: "you have my go"; answers below). Amends ADR-0051 (motion; city
transit beside trains). Follows ADR-0073.

## Context
- God's Eye has three separate time controls: the indicator's period player (and overlays by year), the scheduled
  trains' 24 h clock (ADR-0051), and the live window (ADR-0050). gods-eye-view has one timeline with Live / History /
  Play.
- Nothing lists events in order (earthquakes by year, live events, data changes).
- The pipeline reads 28 city GTFS feeds but publishes counts only (wave 17: "counts only" for the 26 feeds whose
  publishers state no licence). Buses and trams could be drawn on the trains' clock like the trains.
- A scheduled train can be seen but not selected or followed; ADR-0051 said "no animation".

## Owner decisions (2026-12-07)
- Waves B then C, chained. e2e skipped (gate `./build-test.sh --skip-e2e`).
- **Following a vehicle: smooth animation** while the clock plays (none under reduced motion: positions then move once
  a second).
- **City transit: all 28 feeds** are drawn, the 26 without a stated licence credited "licence not stated" (O16) and
  dropped if a publisher objects; ODbL feeds keep their share-alike terms. Overturns "counts only" for these feeds.
- **2026-12-08: interpolate blank station times** ("interpolate the metro") even where the feed does not mark them
  `timepoint=0` (TPBI's metro times only its trip ends), by stop order between the timed calls around them, reported
  as `transit.interpolated-unmarked`, still "scheduled, not live". Such a trip whose times give an impossible average
  speed (under 5 or over 150 km/h) is left out and reported (`transit.trip-implausible-speed`; 185 M4 trips).

## Decision
- **Artifacts:** `transit/<CC>/index.json` (feeds: id, name, source, path, bbox, validity, counts, modes; credits) and
  `transit/<CC>/<feed>.json` (routes, stops with positions, services as calendars + added/removed dates, trips as stop
  indexes and one time per stop; compact); `CountryInfo.transit` (additive optional, ADR-0070). Stops without a
  position are left out and reported; blank station times are interpolated between timed ones (owner, 2026-12-08);
  nothing else is guessed. Size per city measured; loaded only for cities in view.
- **One clock:** trains and transit share `TimetableClock` (date, seconds, `play(speed)`, `pause()`, `advance()`); the
  link keeps `tdate`/`ttime` while playing and is written once on pause. Transit positions: linear between two
  consecutive stops on a straight dashed segment (no shapes, as ADR-0051), "scheduled, not live" everywhere.
- **Timeline bar** (bottom of the map): the period (and overlay years), the scheduled clock (date, 24 h, Play ×N), the
  live window, one at a time or as the page's modes; the panel keeps the choices (switches, the Period select).
- **Event feed:** a chronological list of events in view: live events, features of loaded overlays shown by year
  (dated), data changes from `changelog.json`; a click flies there / selects it.
- **Follow:** clicking a train or a city vehicle opens its card (stops, next stop, destination, operator, source);
  "Follow" keeps it in frame while the clock plays (camera eased each frame; under reduced motion it jumps once a
  second); the stops passed draw as its trail. Never a live claim.

## Consequences
- A new artifact kind (two schemas) and a pipeline step over the 28 feeds; the data bundle grows by the transit files
  (measured in the wave).
- The licence position of 26 feeds is the owner's (non-commercial use; drop on objection).
- More motion on the map while playing; reduced motion and a pause button are always available.
