# Parliament: deputies and senators (sensitive, ADR-0048)

## What it is

Members of parliament per county and legislature, written by `RepresentationStep` (`--only representation`) to
`representation/<CC>.json`. Only MPs are named (name, party, group, official link, official counters). No age, birth
date, address, photo or CV (a test scans fields and values). Never sorted by a counter.

## Sources

- `cdep-deputies` - Camera Deputatilor - `cdep-legal-notice` (non-commercial notice, credited and linked);
  `senat-senators` - Senatul Romaniei - `senat-legal-notice` (same notice).

## Builds

The `representation` step: 5 legislatures (2008-2024) x 43 constituencies; member counters for 2020 and 2024.

`--changed` does not check it (no page has a date). `--only representation --refresh` asks for every page again, newest
legislature first (403 cached cdep.ro pages of 1,107 are 2024's). If the captcha stops it, run it later without
`--refresh`: pages already read stay cached, the others keep their older copy.

## Known source defects

- Constituencies match counties by name (Ilfov's `cir` is 42, Bucharest's 41); the diaspora goes on no place.
- National-minority deputies (2016-2024) form a "Minorități naționale" constituency (number 0, no place) from the
  alphabetical list, which also adds members a constituency page omits (only those seated the whole mandate). In 2008 and 2012 cdep.ro puts them in counties.
- cdep.ro serves a "Firewall Captcha" page (HTTP 200) after about 400 quick requests: detected, never solved, not
  cached; 3-minute wait, three tries, then the step fails and keeps the old file. 1 request per 2 s. A counter a page does not state is null (never 0).
- Senate (senat.ro `FisaSenatori.aspx`): read per session with form posts (`ddLegislatura`, then `cmdSearch`; an empty
  `ddColegiul` gives HTTP 500). A senator is anyone listed in any session. No party at
  election: the last session's party ("-" or empty = none); groups only for 2024.
- A senat.ro answer for another legislature or session is dropped from the cache; a refused cached view state (HTTP
  500) drops that page.

## Adding to it

A new legislature: extend the lists in the two sources; keep the privacy test passing.
