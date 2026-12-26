# ADR 0131: Council votes and seats, the mayor's majority, and the register of associations

- Status: accepted (2026-12-26; the owner asked for the politics group of Research 16, the rules below are the agent's)
- Extends: ADR-0048 (sensitive indicators), ADR-0089 (mayor's continuity), ADR-0096 (vote choice and what Links found leaves out)

## Context

Votes were published for the president, the Chamber of Deputies and the European Parliament. Local elections were left out because every place has its own
competitors: about 90 names on the local ballots of 2012, 250 in 2020, 126 in 2024, most of them alliances of one county or one town. Many candidates
stand as independents, and AEP's files hold their names.

AEP's files give more than the plan expected. All four elections (2012, 2016, 2020, 2024) have votes **and** seats per local council, and votes per
polling station for the county councils. Every total was compared with AEP's own: no vote and no seat differs.

## Decision

- `ro-vote-senate`: as `ro-vote-parliamentary`, 2012-2024.
- `ro-vote-local-council` and `ro-vote-county-council`: votes, share and seats per party. Local seats per UAT; county seats per county only, because the
  council is one for the whole county.
- **Own lines.** A party or alliance has its own line from 1 % of the country's votes in one election **and** on the ballot of two counties or more.
  Without the second condition, alliances such as PSD+ALDE Dolj would have indicators that exist in one county. The rest are "other parties and local
  alliances" (6-17 % of the votes); independents are one sum.
- **The first party is named whatever its size**: `largest_party` (seats, local) and `first_party` (votes, county), so a place won by a local
  alliance does not read as "other". A tie is a category of its own; independents count one by one.
- `ro-mayor-council-majority`: the mayor's party against the council's seats, both as elected on the same day, in six categories, and the party's share of the
  seats. It reads AEP's files again rather than the two published datasets, because those add the small parties up.
- Bucharest: the six sector councils are added up in `ro-vote-local-council`, with no largest party; it has no majority value. Its general mayor of 2024 is
  read from the file of the county councils' presidents, which closes a gap of `ro-mayor-party`.
- All civic: no direction, no rank, no candidate named, never paired with justice. A party named after a person is shown by its abbreviation.
- **Links found does not test them.** The parties and voters of 2024 are those of the Chamber and European votes it tests already, so the same links would come
  back on three more ballots. Correlation and Relations offer them.
- `ro-associations-uat` and `ro-associations-per-1000`: a count of the Ministry of Justice's register, category society, not sensitive. The purposes are never read: they
  can tell a religion, an ethnicity or an opinion. One number in one county is one organisation. The seat is free text: what names no place counts for the
  county and the country only (3.6 % of the associations).

## Consequences

- AEP gives no seats for Bucharest's General Council of 2024, so the county councils have no national total for that year.
- Before 2016 and in 2020 a party's own line can be low where it stood inside a local alliance; a trend over the four elections needs the notes.
- "The mayor's party has no majority" does not mean the mayor has none: agreements between parties are in no file.
- The place files passed 1,024 MB, the size ADR-0037 warns at.
- A new local election needs an entry per council in `AepCouncilElections` and a check of who passes the 1 %.
