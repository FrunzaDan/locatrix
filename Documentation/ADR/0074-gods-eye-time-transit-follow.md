# ADR-0074: God's Eye time: one timeline, an event feed, scheduled city transit, following a vehicle

**Status:** Proposed (wave B, 2026-12-07; owner: "you have my go"). Amends ADR-0051 (motion; city transit beside
trains). Follows ADR-0073.

## Context
- God's Eye had three separate time controls: the period player, the trains' 24 h clock (ADR-0051) and the live
  window (ADR-0050). Nothing listed events in order. The pipeline read 28 city GTFS feeds but published counts only;
  a scheduled train could be seen but not followed.

## Owner decisions (2026-12-07)
- **Following a vehicle:** smooth animation while the clock plays (under reduced motion, positions move once a
  second).
- **City transit: all 28 feeds drawn**, the 26 without a stated licence credited "licence not stated" (O16) and
  dropped if a publisher objects; ODbL feeds keep share-alike terms. Overturns "counts only" (ADR-0054).
- **2026-12-08: interpolate blank station times** by stop order between timed calls, even where the feed does not
  mark them `timepoint=0` (TPBI's metro times only trip ends), reported as `transit.interpolated-unmarked`. A trip
  whose times give an impossible average speed (under 5 or over 150 km/h) is left out
  (`transit.trip-implausible-speed`; 185 M4 trips).

## Decision
- **Artifacts:** `transit/<CC>/index.json` (feeds: id, name, source, path, bbox, validity, counts, modes; credits) and
  `transit/<CC>/<feed>.json` (routes, stops, services, trips as stop indexes and times; compact);
  `CountryInfo.transit` (additive optional, ADR-0070). Stops without a position are left out and reported; nothing
  else is guessed. Loaded only for cities in view.
- **One clock:** trains and transit share `TimetableClock`; the link keeps `tdate`/`ttime`, written on pause. Positions
  are linear between consecutive stops on straight dashed segments (no shapes), "scheduled, not live" everywhere.
- **Timeline bar** at the bottom of the map: period and overlay years, the scheduled clock (Play ×N), the live window.
- **Event feed:** chronological events in view: live events, dated overlay features, data changes from
  `changelog.json`; a click flies there.
- **Follow:** a train or vehicle card (stops, next stop, destination, operator, source); "Follow" keeps it in frame,
  the stops passed draw as its trail. Never a live claim.

## Consequences
- A new artifact kind (two schemas) and a step over the 28 feeds. The licence position of the 26 feeds is the
  owner's (non-commercial use; drop on objection). A pause button and reduced motion are always available.
