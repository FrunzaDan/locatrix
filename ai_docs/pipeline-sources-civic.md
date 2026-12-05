# Pipeline sources (6): civic life and justice

## What it is

Wave 15's sensitive sources (ADR-0048): elections (`civic`), crime and justice counts (`justice`), MPs per county
(`representation/<CC>.json`). Sensitive indicators have no direction and no rank; values are never suppressed. No
person is named except MPs (name, party, group, official link); nobody's age or birth date is published.

## Sources

- AEP elections (`Datasets/Aep*`, sources `aep-ogl` OGL-ROU-1.0, `aep` CC BY 4.0, `aep-prezenta` licence not stated):
  `ro-turnout-{presidential,parliamentary,european,local,referendum}` (25 elections 2009–2025; wave 16 added
  parliament 2012 from data.gov.ro and presidential 2019 rounds 1–2 from prezenta.roaep.ro) and `ro-mayor-party`
  (2012, 2020, 2024; categorical, 153 parties and alliances as AEP writes them; the five main parties carry
  their own colour, `AepMayorPartyBuilder.PartyColors`).
- `ro-voters-age-sex-{type}` (wave 16, `AepVotersAgeSexBuilder`): 12 presence files 2019–2025; per round the total,
  the 10 age-by-sex groups (`partOf` the total) and their 10 shares. Voters, not turnout (no registered voters by
  age); the single-year columns are never read. 2019–2020 are SIMPV presence counts, not final results.

- Deputies (`Representation/`, step `representation`, `--only representation`; cdep.ro, non-commercial notice,
  credited and linked): 5 legislatures (2008–2024) × 43 constituencies, member pages (counters) for 2020 and 2024, to
  `representation/<CC>.json` (catalog `countries[].representation`); constituencies matched to counties by name
  (Ilfov's `cir` is 42, Bucharest's 41); diaspora on no place. National-minority deputies (2016–2024) form a `Minorități naționale` constituency (number 0, no
  place) from the alphabetical list, which also adds members a constituency page leaves out (it lists only those seated
  for the whole mandate; 2016: +64); in 2008 and 2012 cdep.ro puts them in counties.
- Senate (`senat-senators`, senat.ro `FisaSenatori.aspx`, same non-commercial notice as cdep.ro): 2024 only, 134
  senators, party now only. Older legislatures need an ASP.NET form post, which `RawStore` cannot send.

## Gotchas

- Turnout = voters on every list ÷ the permanent lists (AEP's definition). Stations abroad and postal votes go to no
  UAT and are counted apart. A national value only when every county has stations.
- An xls with exactly 16,384 rows is cut (Excel 95): its last county is dropped and reported (European 2009 loses
  Vâlcea, Vrancea, Bucharest, so no national value).
- Places by SIRUTA, then by name through the shared `UatNameMatcher.Resolve` with `UatLocalities` (wave 16); a
  plate-code county is learned from the same file's coded stations; "_" in 2012 names is a lost letter (Ț…), retried
  and reported. 2012's own 41.76 % divides by every list; Locatrix uses the permanent lists (41.99 %, noted).
- Age bands ≠ the file's total at 80 (European 2019) and 82 (referendum 2019) stations: warned, published as given.
- SIRUTA 63171 (Băneasa, 2020) is not in SIRUTA 2026: placed by name, reported. Locals 2012 re-runs (24 June) are
  reported, not merged; mayor ties give no value, reported; Bucharest's general mayor 2024: no file found.
- Candidate names are never read into the output (a test greps 3,449 names). A registered party name that contains a
  person's name is shown by the party's abbreviation (`AepMayorPartyBuilder.ShownParty`: PP-DD).
- AEP's party names keep their cedillas and straight quotes: they live in `Localisation/ro/elections-source.json`
  (`origin: source`), not with Locatrix's own Romanian.
- cdep.ro's firewall serves a "Firewall Captcha" page (HTTP 200) after ~400 quick requests: it is detected, never
  solved: the page is not cached, a 3-minute wait, three tries, then the step fails and keeps the old file. Pace 1
  request per 2 s; a cold run takes about 25 min. A counter a page does not state is null ("–" on the card, never 0).
- `representation/<CC>.json` holds names, parties (at election and now), group, official page link and the official
  counters only: no age, birth date, address, photo, CV; a test scans field names and values. Never sorted by a counter.
