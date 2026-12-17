# Situr: the tourism authority's registers

## What it is

SITUR (se.situr.gov.ro), the register of classified accommodation, food service, travel agencies, information
centres, guides, ski slopes and resorts, with daily XLSX exports. Counted per place (ADR-0076); e-mails, web addresses and registration or tax numbers are never published.
Records behind the counts (ADR-0083, `SiturItems`): accommodation units and bed places, agencies, ski slopes, resorts and
the struck-off/withdrawn lists, one record per entry (weight = bed places or metres for those two); a name and operator
only when the operator's name carries a company form or is a public body (never PFA/II/IF, never only a given name). Every UAT gets a value (0 where none: it is the legal list; the build report counts these zeros, `situr.zeros`), except
where every entry gives "-" for a measure (see Zeros); counties and country are sums of the numbers given, so unplaced rows are in no value. Places by `UatNameMatcher.Resolve`, never another county
(`situr.placement`, `geo.fuzzy_match`, `geo.unmatched`).

## Sources

- `situr-tourism`: SITUR open data; licence not stated (no licence or terms on OpenDataMain or the list pages, read
  2026-12-08); public information, reusable with credit (Law 179/2022; INS by phone 2026-12-08, Research 06);
  commercial use unconfirmed.

## Builds

One snapshot per build; period = the year of the lists' "actualizată la" date.

| Dataset | Lists (`ExportToExcel?type=`) |
|---|---|
| `ro-situr-accommodation` | `listaCazari` (units, places, by type and class) |
| `ro-situr-food-service` | `listaAlimentatie` |
| `ro-situr-travel-agencies` | `listaAgentii` |
| `ro-situr-delisted` | the six `…Radiate` / `…Retrase` lists |
| `ro-situr-information-centres` | `listaCentreInformare` (place from the address) |
| `ro-situr-ski-slopes` | `listaPartii` (slopes, length, difficulty) |
| `ro-situr-resorts` | `listaStatiuni` (national and local interest) |

Two-source check `ro-accommodation-ins-situr`: TEMPO TUR101C units vs SITUR units with ≥ 5 bed places, per county.

## Known source defects

Measured on the exports of 2026-12-08:
- Localities are names, not SIRUTA codes: `listaCazari` 32,394 rows, 32,292 placed (17 through the cited Râșca →
  Rișca rename); 15 with a blank county, 46 with a blank locality, 41 whose locality is not in their county ("Beliş"
  under Alba, "Tăşnad" under Suceava).
- Ski slopes: 15 of 237 (build of 2026-12-14; 17 before a spaced dash, "BRAN - POARTA", was split and "Bran" matched) name only a ski area ("Straja", "Rânca", "Sureanu"); 63 have no difficulty. Resorts: 11 of
  200 names are neither UAT nor SIRUTA locality ("Stâna de Vale", "Băile Turda"); "Salonta | Local | BIHOR" is listed
  twice (counted once).
- `listaCazari`: 33 rows give "-" spaces, 43 "-" bed places, 5 a class without a level ("undefined - MARGARETE",
  " - "). `listaAlimentatie`: most rows give "-" seats (not published).
- `listaGhizi` (read 2026-12-14: 9,430 rows) has only name, certificate number, date and type (national/local), no county or locality: guides are not counted (a national count would not be a sum of UATs, and the rows are people's names). The sources give no coordinates for slopes or resorts, so the 15 slopes and 11 resorts that name only an area stay reported. `rootaccounts` is a login page.

Zeros (measured on the exports of 2026-12-08): no measured column (spaces, bed places, ski length) prints a 0, so a 0
is "no entry" (1,496 of 3,181 UATs have no accommodation unit). "-" means no number given, not 0: of 43 rows with "-"
bed places, 15 list spaces (a hotel in Eforie with 30, Cârna's campsite with 5, a Bilca unit with 8). A UAT whose
every entry gives "-" for a measure has no value of it (Bilca, Cârna for bed places), warned `situr.no_number` with
the places; where only some do, the value sums the numbers given (info `situr.no_number`). The notes say so.

## Adding to it

A new list: a `SiturList` in `SiturLists`, its measures in a `SiturDataset` of `SiturDatasets.All`, Romanian in
`Core/Localisation/ro/situr.json`.
