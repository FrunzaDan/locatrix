# ADR-0054: Static public-transport timetables (GTFS) as a source kind

**Status:** Proposed, implemented in wave 17 (2026-12-05). Research 10 §5–6. Feeds drawn on the map: ADR-0074.

## Context
- Bucharest–Ilfov (TPBI, one regional feed), Cluj and Iași publish static GTFS zips; more cities are mirrored on
  external.gtfs.ro. None states a licence (owner rule O16: used, the gap recorded). GTFS-RT feeds have no CORS and wait
  for a proxy (ADR-0053).
- Most UATs have no city transport feed, so a missing feed is not a zero.

## Decision
- A generic `gtfs-static` spec kind (`Sources/Gtfs/`) lists the feeds (URL, operator, source id); no city is named in
  C#. One dataset per country (`ro-city-transit`): per UAT and county, stops, routes and scheduled departures on an
  average weekday of the current calendar (`calendar` and `calendar_dates` applied); validity in the notes. Ratios
  (`ro-city-transit-per-1000`) are spec files over it.
- Stops are placed by point-in-polygon; stops outside every UAT are reported. A UAT without a feed has no value.
- Each feed is its own `SourceInfo`, "licence not stated", attribution naming the operator.
- An expired feed is left out with a `gtfs.expired` warning (its UATs lose their values) rather than the dataset
  going stale (assumed; owner may overturn).
- No live positions; no shapes redistributed.

## Consequences
- A new city is one line in the spec. The kind has the full `checks` block since wave 21 (ADR-0055 amendment).
- Wave 17 published 17 feeds (172 UATs, 18 counties); the spec now lists 28 (ADR-0074).
