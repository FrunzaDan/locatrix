# Aep: election results (sensitive, ADR-0048)

## What it is

Permanent Electoral Authority data: turnout, the mayor's party, voters by age and sex. Sensitive (`civic`): no
direction, no rank, never suppressed. No candidate is named (a test greps 3,449 names). MPs: [Parliament](../Parliament/README.md).

## Sources

- `aep-ogl` (OGL-ROU-1.0) and `aep` (CC-BY-4.0, 2020 packages): AEP via data.gov.ro.
- `aep-prezenta`: AEP, licence not stated; credit adds "public information, reusable with credit (Law 179/2022)" (INS
  by phone, 2026-12-08, Research 06).

## Builds

`ro-turnout-{presidential,parliamentary,european,local,referendum}` (25 elections 2009-2025), `ro-mayor-party`
(2012/2016/2020/2024, categorical), `ro-voters-age-sex-{presidential,parliamentary,european,local,referendum}` (2019-2025).

`ro-mayor-continuity` (derived from `ro-mayor-party` by `AepMayorContinuityBuilder`, ADR-0089): per election 2016,
2020, 2024, same party / another party / independent both times / independent → party / party → independent.

## Known source defects

- Mayor continuity: an alliance that changed its name reads as another party (e.g. USL in 2012); persons are never
  compared.

- Turnout = voters on every list / permanent lists (AEP's definition). Stations abroad and postal votes go to no UAT.
  A national value only when every county has stations. 2012's own 41.76 % divides by every list; Locatrix 41.99 %
  (noted); BEC 2016 48.17 % vs Locatrix 48.97 % likewise.
- An xls of exactly 16,384 rows is cut (Excel 95): the last county is dropped, reported (European 2009: no national value).
- A plate-code county is learned from the same file's coded stations; "_" in 2012 names is a lost letter (retried,
  reported). SIRUTA 63171 (Baneasa, 2020) is not in SIRUTA 2026: placed by name, reported.
- Age bands differ from the total at 80 (European 2019) and 82 (referendum 2019) stations: warned, published.
- Locals re-runs 2012 (24 June) and 2016 (19 June: Sag, Valcelele) are reported, not merged. 2016 winners come from
  `exportmandate.csv`, not summed votes (independents can share one `CodUnic`). 2020 and 2024 votes are tallied per
  candidate (2020: the competitor as written; 2024: the column), never per party, so independents are not pooled; the
  winner is then read as its party. Ties give no value. Bucharest general mayor 2024: no file. Locals 2008: no source
  (reCAPTCHA, not bypassed).
- Candidate names are never read; a party named after a person shows its abbreviation (PP-DD). AEP's party names keep
  cedillas and straight quotes (`Localisation/ro/elections-source.json`, `origin: source`).
- Voters by age 2019-2020 are SIMPV presence counts, not final results; voters, not turnout; single-year columns unread.

## Adding to it

A new election: an `AepElectionFile` entry in `AepElections.cs`; the licence is read per package.
