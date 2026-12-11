# ADR-0051: Scheduled movement from published timetables

**Status:** Proposed (2026-12-05, wave 16). Research 07 ADR 4 (notes removed 2026-12-11; live transport now in Research 12 §3).
Amended by ADR-0074 (one clock with city transit, motion allowed).

## Context
- Romania has no official live train feed; delays exist only inside InfoFer's portal.
- The pipeline already reads Informatică Feroviară's yearly XML timetables (OGL-ROU-1.0 or CC BY 4.0 per operator)
  for trains per weekday per UAT and the `rail-stations` overlay. A map of where trains should be needs no live
  source, but must never be mistaken for live positions or track geometry.

## Decision
- **Artifact:** `timetables/<CC>.json`: stations (id, name, UAT, position) and per train its operator, number, service
  days (the timetable's pattern and validity) and ordered stops with times. Schema-checked, credited per operator,
  no personal data. Split per operator past 5 MB gzip (as built: 2.04 MB, 0.28 MB gzip; no split).
- **Clock:** God's Eye "Scheduled trains" under Overlays: a 24 h scrubber for a date; each train is drawn between its
  two stops, interpolated linearly, on a straight dashed segment (no OSM track, so no ODbL); a chip says "Scheduled
  positions from the timetable, not live". The clock is in the URL (`tdate=`, `ttime=`).
- **Dossier:** a station's place shows its next three scheduled departures, labelled "scheduled (timetable)".
- **Never:** delays, "on time", or a live claim. Stations the reader flags as suspect (`positionSuspect`: 21 ends of
  12 suspect stretches, a superset of the 7 the OSM check confirmed) are drawn where the exporter puts them, with the
  warning.
- **Accessibility:** running trains are table rows; the scrubber is a slider with a text value; no motion under
  reduced motion.

## Consequences
- A new artifact kind with schema, performance case and e2e test; reuses the rail readers.
