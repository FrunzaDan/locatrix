# ADR-0054: Static public-transport timetables (GTFS) as a source kind

**Status:** Proposed (2026-12-05, wave 17 plan `agent-plan-2026-12-05b.md`). Research 10 (`10-bucharest-gtfs.md`,
`10-city-gtfs.md`).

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
