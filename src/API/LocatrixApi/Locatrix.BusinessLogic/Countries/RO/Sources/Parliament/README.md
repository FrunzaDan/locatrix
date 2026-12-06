# Parliament: deputies and senators (sensitive, ADR-0048)

## What it is

Members of parliament per county and legislature, to `representation/<CC>.json` (catalog `countries[].representation`).
`RepresentationStep` (`--only representation`) runs `CdepRepresentationSource` + `CdepParser` and
`SenateRepresentationSource` + `SenateParser`. Only MPs are named (name, party, group, official link, official
counters). No age, birth date, address, photo or CV: a test scans field names and values. Never sorted by a counter.

## Sources

- `cdep-deputies` - Camera Deputatilor - `cdep-legal-notice` (non-commercial notice, credited and linked);
  `senat-senators` - Senatul Romaniei - `senat-legal-notice` (same notice).

## Builds

The `representation` step: 5 legislatures (2008-2024) x 43 constituencies. Member pages (counters) for 2020 and 2024.

## Known source defects

- Constituencies are matched to counties by name (Ilfov's `cir` is 42, Bucharest's 41); the diaspora goes on no place.
- National-minority deputies (2016-2024) form a "Minorități naționale" constituency (number 0, no place) from the
  alphabetical list. It also adds members a constituency page leaves out (it lists only those seated for the whole
  mandate; 2016: +64). In 2008 and 2012 cdep.ro puts them in counties.
- cdep.ro's firewall serves a "Firewall Captcha" page (HTTP 200) after about 400 quick requests: detected, never solved;
  not cached, a 3-minute wait, three tries, then the step fails and keeps the old file. Pace 1 request per 2 s; a cold
  run takes about 25 min. A counter a page does not state is null ("-" on the card, never 0).
- Senate (senat.ro `FisaSenatori.aspx`, 2008-2024): read session by session with form posts (`IRawStore.PostFormAsync`:
  the `ddLegislatura` post-back, then a `cmdSearch` post per session; never send the empty `ddColegiul`, else HTTP 500).
  A senator is every member listed in any session (2020 has 151 names for 136 seats). No party at election on the
  site: the last session's party, "-" or empty = none; groups only for 2024. 62 requests, 33 MB, about 106 s cold.
- A senat.ro answer that is not the list asked for (legislature and session checked) is dropped from the cache with
  the page posted; a refused cached view state (HTTP 500) drops that page, so the next build starts fresh.

## Adding to it

A new legislature: extend the lists in the two sources; keep the privacy test passing.
