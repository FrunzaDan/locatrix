# ADR-0076: Road lines measured per place and register lists counted per place (CESTRIN, SITUR)

**Status:** Proposed (wave 23, 2026-12-08; owner: "start the next wave with CESTRIN and SITUR").

## Context
- Both sources have a blank licence. An INS statistician confirmed by phone (2026-12-08) that Romanian
  public-institution data is free to use with the source given and the data unaltered (Research 06). Both keep
  "licence not stated", commercial use "unconfirmed", and the credit adds "public information, reusable with credit
  (Law 179/2022)".
- CESTRIN's road construction programme: 225 polylines (motorways, expressways, bypasses, national roads; in use,
  being built, planned) on a keyless ArcGIS FeatureServer; opening year is free text.
- SITUR's registers: one row per unit (accommodation, food service, agencies, guides, …) with locality names, not
  SIRUTA, and e-mails and names of sole traders.
- Nothing measured a line inside a place or counted register rows per place. Generic kinds were deferred until a
  second user exists.

## Decision
- Code modules `Countries/RO/Sources/Cestrin` and `…/Situr`.
- **CESTRIN:** a line overlay, one feature per section with its published fields and a stage derived from the
  category (in use / being built / being prepared / other; rule in the notes). Km per county and UAT: geometry
  clipped by ANCPI boundaries, length in a metric projection, per stage and road class, as a snapshot (period = build
  year; the service's last-edit date in the notes). `lungime_km` kept as published; a section whose geometry length
  differs by over 10 % is reported, never corrected. An opening year is read only from unambiguous text ("ANUL 2013",
  "2024", a full date); "ESTIMAT …" is a planned year; other texts are reported as unread. No km-opened-by-year series
  unless every section in use has a read year.
- **SITUR:** each list read from its daily XLSX; rows placed by county + `Localitate` (falling back to `Localitate
  componentă`); unmatched rows reported with counts, never spread. Only counts and sums per place (units, rooms, bed
  places by type and classification); never a unit's name, operator, e-mail, web address, registration number or
  coordinates. Period = the year of the list's "actualizată la" date. Struck-off and withdrawn lists counted
  separately. Tourist guides are people: counts per county only.
- **Two sources:** SITUR classified accommodation vs INS TEMPO TUR101C as a check (ADR-0042; info, definitions differ:
  TEMPO counts units with at least 5 bed places).

## Consequences
- Locality name matching is a new failure mode: the match report is the measure of quality.
- A third user of either computation would justify a generic kind.
