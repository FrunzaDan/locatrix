# ADR-0051: Scheduled movement from published timetables

**Status:** Proposed (2026-12-05, wave 16 (`Documentation/Roadmap/history.md`)). Research 07 ADR 4 (`gods-eye-design.md`
§4 "Timetable clock", phase G3; `live-transport.md`). Owner question 14 of the plan, taken at the recommendation.

## Context
- There is no official live train feed in Romania (`live-transport.md`); delays exist only inside InfoFer's portal.
- The pipeline already reads Informatică Feroviară's yearly XML timetables (OGL-ROU-1.0 or CC BY 4.0 per operator,
  wave 14) and publishes trains per weekday per UAT and the `rail-stations` overlay; the per-train stops are read but
  not published.
- A map of where trains should be now, from the timetable, needs no live source and no backend, but it must never be
  mistaken for live positions or for track geometry.

## Decision
- **Artifact.** The pipeline publishes `timetables/<CC>.json`: stations (id, name, UAT id, the position the overlay
  already uses) and, per train, its operator, number, the service days (the timetable's own day pattern, validity
  dates) and the ordered stops with arrival/departure times. Schema-checked; credited per operator package; no
  personal data exists in it. Size measured; split per operator if it passes 5 MB gzip.
- **The clock.** God's Eye offers "Scheduled trains" under Overlays (not under Live): a 24 h scrubber for a chosen
  date; each running train is drawn between its two stops at the scrubbed time, interpolated linearly, on a **straight
  dashed segment** (no OSM track, so no ODbL); a chip says "Scheduled positions from the timetable, not live".
- **The dossier.** A station's place shows its next three scheduled departures (train, destination, time) for the
  date, labelled "scheduled (timetable)".
- **Never.** No delay, no "on time", no live claim; no position between stations that are more than the timetable's
  own consecutive stops apart; the 7 misplaced stations the build report flags (wave 15 K) are drawn where the
  exporter puts them, with the report's warning.
- **Accessibility.** The trains running at the scrubbed time are rows in the table view; the scrubber is a slider
  with a text value; no motion under reduced motion (the scrubber jumps).

## Consequences
- A new artifact kind with its schema, a performance case and an e2e test with a fixed date.
- Reuses the rail readers; no new source.

## Implementation (2026-12-05, wave 16 agent T)
- Step `timetables` writes `timetables/<CC>.json` (2.04 MB, 0.28 MB gzip; no split). The 21 ends of the reader's 12
  suspect stretches are flagged `positionSuspect` (a superset of the 7 the OSM check confirmed; that check needs the
  OSM extract only the overlay step loads). No autoplay; departures default to now in the timetable's zone, moved into
  its validity. The clock is kept in the URL (`tdate=`, `ttime=`; wave 17 C) and departures load on a button.
