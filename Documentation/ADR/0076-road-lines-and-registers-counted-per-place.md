# ADR-0076: Road lines measured per place and register lists counted per place (CESTRIN, SITUR)

**Status:** Proposed (wave 23, 2026-12-08; owner: "start the next wave with CESTRIN and SITUR", e2e skipped).

## Context
- Two public-institution sources with a blank licence are now usable: an INS statistician confirmed by phone
  (2026-12-08) that Romanian public-institution data is free to use with the source given and the data unaltered
  (Research 06). Both keep "licence not stated", commercial use "unconfirmed", and the credit adds "public information,
  reusable with credit (Law 179/2022)".
- CESTRIN's road construction programme is 225 polylines (motorways, expressways, bypasses, national roads; in use,
  being built, planned) on a keyless ArcGIS FeatureServer. Its opening year is free text.
- SITUR's registers are one row per unit (accommodation, food service, agencies, guides, …) with locality names, not
  SIRUTA codes, and hold e-mails and names of sole traders.
- The pipeline counts overlay points per UAT (`point-count`, ADR-0045) and reads closed tables with one row per place
  (`table`, ADR-0061). Nothing measures a line inside a place, and nothing counts register rows per place.

## Options
1. Overlays only (lines and points drawn, no values per place).
2. Values per place built in code inside each source's module, with an overlay where there is geometry.
3. New generic spec kinds (line length per place; row counts per place) first.

## Decision
Option 2, keeping 3 open for a second user.
- **CESTRIN:** a line overlay of the programme, one feature per section, with its published fields (category, road,
  km range, contractor company, length, physical and financial progress as published, dates, opening year as
  published) and a stage derived from the category (in use / being built / being prepared / other), the rule shown in
  the notes. Km per county and UAT: each section's geometry clipped by the ANCPI boundaries, length computed in a
  metric projection, per stage and road class, as a snapshot (period = the build's year, the service's last-edit date
  in the notes). The published `lungime_km` is kept as published; a section whose geometry length differs from it by
  over 10 % is reported, never corrected. An opening year is read only from an unambiguous text ("ANUL 2013",
  "2024", a full date); "ESTIMAT …" is a planned year, never an opening; several stages or other texts are reported
  as unread with the text. No series of km opened by year unless every section in use has a read year (else the
  owner decides).
- **SITUR:** each list is read from its daily XLSX export; rows are placed on a UAT by county + locality name
  (`Localitate`, falling back to `Localitate componentă`), with the unmatched rows reported with counts, never spread.
  Only counts and sums per place are published (units, rooms, bed places by type and classification, as columns
  allow); never a unit's name, operator, e-mail, web address, registration number or coordinates. Period = the year of
  the list's "actualizată la" date, the full date in the notes; one snapshot per build, no history. Struck-off and
  withdrawn lists are counted separately. Tourist guides are people: counts per county only, if the list has one.
- **Two sources:** SITUR's classified accommodation vs INS TEMPO TUR101C is declared as a two-source check (info, the
  definitions differ: TEMPO counts units with at least 5 bed places existing in the year).

## Consequences
- Two code modules (`Countries/RO/Sources/Cestrin`, `…/Situr`), three sources, one line overlay, up to four point
  overlays, several datasets; a God's Eye scene "Roads being built" may use the overlay.
- Name matching of localities is a new failure mode: its report is the measure of quality.
- A third user of either computation would justify option 3 (a generic kind).
