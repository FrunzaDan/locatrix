# Aep: election results (sensitive, ADR-0048)

## What it is

Permanent Electoral Authority data: turnout, who each place voted for, the mayor's party, voters by age and sex.
Sensitive (`civic`): no direction, no rank, never suppressed. Presidential candidates are named (owner, 2026-12-21);
no other candidate is. MPs: [Parliament](../Parliament/README.md).

## Sources

- `aep-ogl` (OGL-ROU-1.0) and `aep` (CC-BY-4.0, 2020 packages): AEP via data.gov.ro.
- `aep-prezenta`: AEP, licence not stated; credit adds "public information, reusable with credit (Law 179/2022)".

## Builds

`ro-turnout-{presidential,parliamentary,european,local,referendum}` (25 elections 2009-2025), `ro-mayor-party`
(2012/2016/2020/2024, categorical), `ro-voters-age-sex-{presidential,parliamentary,european,local,referendum}` (2019-2025).

`ro-mayor-continuity` (`AepMayorContinuityBuilder`, ADR-0089): same party / another party / independent both times / independent → party / party → independent.

`ro-vote-{presidential,parliamentary,european}` (`AepVoteChoiceBuilder`): valid votes, votes and share per competitor.
Presidential 2009-2025 by round (`r1_`, `r2_`); Chamber of Deputies 2012-2024; European 2009-2024. `AepVoteElections` = files and columns,
`AepCompetitors` = slugs (same slug across years only for the same legal party; an alliance is its own competitor).
Own line from 1 % of the file's valid votes in one election, else `other`; independents of party ballots are one line,
summed while reading, never named. Station votes are added up per place by `AepTurnout.AddUp`.

## Known source defects

- Mayor continuity: an alliance that changed its name reads as another party (e.g. USL in 2012); persons are never
  compared.
- Turnout = voters on every list / permanent lists (AEP's definition). Stations abroad and postal votes go to no UAT.
  A national value only when every county has stations. 2012's own 41.76 % divides by every list.
- The European 2009 xls holds its sheet twice: an Excel 95 copy cut at 16,384 rows and the whole one (18,318), which
  `XlsReader` reads. In it, one station of Vulcan and one of Tiganasi carry another UAT's code: placed by code, reported.
- Votes: 2012 gives no party ("NULL") for the candidates of 11 colleges: counted as independents. 2019 presidential
  files hold stations in Romania only. Votes by post (separate files, 2024-2025) go to no place, so they are not read.
- "_" in 2012 names is a lost letter (retried,
  reported). SIRUTA 63171 (Baneasa, 2020) is not in SIRUTA 2026: placed by name, reported.
- Age bands differ from the total at 80 (European 2019) and 82 (referendum 2019) stations: warned, published.
- Locals re-runs 2012 (24 June) and 2016 (19 June: Sag, Valcelele) are reported, not merged. Ties give no value. Bucharest general mayor 2024: no file. Locals 2008: no source
  (reCAPTCHA, not bypassed).
- A party named after a person shows its abbreviation (PP-DD). AEP's party names keep
  cedillas and straight quotes (`Localisation/ro/elections-source.json`, `origin: source`).
- Voters by age 2019-2020 are SIMPV presence counts, not final results; voters, not turnout; single-year columns unread.

## Adding to it

A new election: an `AepElectionFile` entry in `AepElections.cs`, its results file in `AepVoteElections.cs` (a competitor on
no list stops the build); the licence is read per package.
