# ADR-0054: Static public-transport timetables (GTFS) as a source kind

**Status:** Proposed, implemented in wave 17 (2026-12-05, `Roadmap/history.md` "Wave 17"). Research 10 (`10-research.md` §5,
`10-research.md` §6).

## Context
- Bucharest–Ilfov (TPBI, one regional feed), Cluj and Iași publish static GTFS zips; a dozen more cities are mirrored on
  external.gtfs.ro. None states a licence (owner rule O16: used, the gap recorded). Their GTFS-RT feeds have no CORS
  header and wait for a proxy (ADR-0053).
- Coverage is uneven: most UATs have no city transport feed, so a missing feed is not a zero.

## Options
1. One builder per city. 2. **A generic `gtfs-static` spec kind: the spec lists the feeds (URL, operator, source id),
   the builder places stops in UATs and publishes counts.** 3. Wait for M2.

## Decision (proposed)
- Option 2. A spec file of kind `gtfs-static` lists the feeds; no city is named in C#. One dataset per country with,
  per UAT and per county: stops, routes, and scheduled departures on an average weekday of the feed's current
  calendar (trips × stops served, `calendar` and `calendar_dates` applied), with the feed's validity in the notes.
- Stops are placed by point-in-polygon on the UAT boundaries (as the rail positions); stops outside every UAT are
  reported. A UAT without a feed has no value (never 0); the catalog says which feeds exist.
- Each feed is its own `SourceInfo` with "licence not stated" and its URL; the attribution names the operator.
- No live positions, no shapes redistributed; GTFS-RT stays out until a proxy exists.

## Consequences
- A new city is one line in the spec. A feed whose calendar has expired publishes nothing new and is reported stale.
- Per-capita ratios (departures per 1,000 residents) are spec files over the new dataset.

## Implementation (wave 17 G, 2026-12-05)
- `gtfs-static` kind (`Specs/GtfsStaticSpec.cs`), `Sources/GtfsFeed.cs` (streaming zip reader, no new package),
  `Datasets/GtfsStaticBuilder.cs`; `ro-city-transit` (stops, routes, average-weekday departures; 172 UATs, 18 counties,
  the country) and `ro-city-transit-per-1000`. 17 feeds (TPBI + 16 external.gtfs.ro), each its own `SourceInfo`,
  licence not stated (O16). An expired feed is left out with a `gtfs.expired` warning (its UATs lose their values)
  rather than the dataset going stale (assumed; owner may overturn). No `checks` block on this kind yet.
