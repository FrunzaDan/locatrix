# Aep: election results (sensitive, ADR-0048)

## What it is

Election data from the Permanent Electoral Authority: turnout per polling station, the mayor's party, and voters by age
and sex. Sensitive indicators (`civic`) have no direction and no rank; values are never suppressed. No candidate is
named (a test greps 3,449 names). MPs: [Parliament](../Parliament/README.md).

## Sources

- `aep-ogl` (OGL-ROU-1.0) and `aep` (CC-BY-4.0, 2020 packages): AEP via data.gov.ro; `aep-prezenta`: AEP, licence not stated; the credit adds "public information, reusable with credit (Law 179/2022)" (INS by phone, 2026-12-08, Research 06).

## Builds

`ro-turnout-{presidential,parliamentary,european,local,referendum}` (`AepTurnoutBuilder`, 25 elections 2009-2025),
`ro-mayor-party` (`AepMayorPartyBuilder`, 2012/2016/2020/2024, categorical, five main parties with own colours),
`ro-voters-age-sex-{presidential,parliamentary,european,local,referendum}` (`AepVotersAgeSexBuilder`, 2019-2025).

## Known source defects

- Turnout = voters on every list / the permanent lists (AEP's definition). Stations abroad and postal votes go to no
  UAT and are counted apart. A national value only when every county has stations.
- An xls with exactly 16,384 rows is cut (Excel 95): the last county is dropped, reported (European 2009: no national value).
- Places by SIRUTA, then by name through `UatNameMatcher.Resolve`; a plate-code county is learned from the same file's
  coded stations; "_" in 2012 names is a lost letter, retried and reported. 2012's own 41.76 % divides by every list;
  Locatrix uses the permanent lists (41.99 %, noted); BEC 2016 48.17 % vs Locatrix 48.97 % likewise.
- Age bands differ from the total at 80 (European 2019) and 82 (referendum 2019) stations: warned, published. SIRUTA 63171
  (Baneasa, 2020) is not in SIRUTA 2026: placed by name, reported.
- Locals 2012 re-runs (24 June) and 2016 re-runs (19 June: Sag, Valcelele) are reported, not merged. 2016 (data.gov.ro `...-2014-t1`) winners
  come from the list of mandates (`exportmandate.csv`), not summed votes: independents can share one `CodUnic`. Mayor ties
  give no value. Bucharest's general mayor 2024: no file. Locals 2008: no source (reCAPTCHA; not bypassed).
- Candidate names are never read. A party name that contains a person's name is shown by its abbreviation
  (`AepMayorPartyBuilder.ShownParty`: PP-DD). AEP's party names keep cedillas and straight quotes: they live in
  `Localisation/ro/elections-source.json` (`origin: source`).
- Voters by age: 2019-2020 files are SIMPV presence counts, not final results; voters, not turnout (no registered
  voters by age); the single-year columns are never read.

## Adding to it

A new election: add an `AepElectionFile` entry in `AepElections.cs`; the licence is read per package.
