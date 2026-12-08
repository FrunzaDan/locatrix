# Situr: the tourism authority's registers

## What it is

SITUR (se.situr.gov.ro) is the tourism authority's register of classified accommodation, food service units, travel
agencies, information centres, licensed guides, ski slopes and resorts, with daily open-data exports (XLSX). Wave 23
(ADR-0076) counts the entries per place; names, e-mails and operators are never published.

## Sources

- `situr-tourism`: SITUR open data; licence not stated (no licence or terms on OpenDataMain or the list pages, read
  2026-12-08); public information, reusable with credit (Law 179/2022; INS by phone 2026-12-08, Research 06);
  commercial use unconfirmed.

## Builds

One `SiturDatasetBuilder` per dataset of `SiturDatasets.All` (one snapshot per build; period = the year of the lists'
"actualizată la" date, the dates in the first note):

| Dataset | Lists (`ExportToExcel?type=`) | Indicators |
|---|---|---|
| `ro-situr-accommodation` | `listaCazari` | units, spaces, bed places, units with ≥ 5 places; units and places by 11 type groups; units by class 1–5 (31, cap 32) |
| `ro-situr-food-service` | `listaAlimentatie` | units; restaurants, bars and cafés, other types |
| `ro-situr-travel-agencies` | `listaAgentii` | agencies; organisers, online organisers, intermediaries, online intermediaries |
| `ro-situr-delisted` | the six `…Radiate` / `…Retrase` lists | struck-off and withdrawn accommodation, food service units, agencies |
| `ro-situr-information-centres` | `listaCentreInformare` | accredited centres (place from the address) |
| `ro-situr-ski-slopes` | `listaPartii` | slopes, length (m), easy / medium / difficult |
| `ro-situr-resorts` | `listaStatiuni` | resorts; national and local interest |

- `SiturSheet`: the title row (date), the header row (columns found by name key), the rows. A missing column fails
  the step; a list without a date fails it.
- `SiturPlacer`: county by name; locality through `UatNameMatcher.Resolve` with SIRUTA's localities (`UatLocalities`),
  candidates in order (UAT part of "Com. X, Sat Y", whole text, village part, "Localitate componentă"; resorts: a UAT
  the name gives, the name, its hyphen parts). Never another county. `SiturLedger` writes `situr.placement` (rows by
  fate and match kind), `geo.fuzzy_match` (village, spelling, rename matches) and one `geo.unmatched` warning per
  reason with counts per county and the texts.
- Every UAT gets a value (0 where the list has none, unflagged: the register is the legal list of certified units);
  counties and the country are sums of the UATs (`LevelSums`), so rows on no place are in no value.
- Declared checks (`IDeclaresChecks`): range ≥ 0, sums UAT → county → country, coverage 42 counties and the country.
- Two-source check `ro-accommodation-ins-situr` (`Countries/RO/checks.json`): TEMPO TUR101C units vs SITUR units with
  ≥ 5 bed places, per county (info).

## Known source defects

Measured on the exports of 2026-12-08 (see the build report for each build):
- Localities are names, not SIRUTA codes: `listaCazari` 32,394 rows, 32,292 placed (17 through the cited Râșca → Rișca
  rename, a few through villages or spellings); 15 with a blank county, 46 with a blank locality, 41 whose locality is
  not in their county (some name a place of another county: "Beliş" under Alba, "Tăşnad" under Suceava).
- Ski slopes: 15 of 237 name only a ski area ("Straja", "Rânca", "Sureanu"), no UAT or SIRUTA locality; 63 have no
  difficulty. Resorts: 11 of 200 names are neither a UAT nor a SIRUTA locality ("Stâna de Vale", "Băile Turda");
  "Salonta | Local | BIHOR" is listed twice (counted once).
- `listaCazari`: 33 rows give "-" spaces, 43 "-" bed places, 5 a classification without a level ("undefined -
  MARGARETE", " - "). `listaAlimentatie`: most rows give "-" seats (not published).
- `listaGhizi` has no county or locality: guides are not counted per place. `rootaccounts` is a login page.

## How to add

A new SITUR list: a `SiturList` in `SiturLists` (type, required columns, how a row gives its county and candidate
names), then its measures in a `SiturDataset` of `SiturDatasets.All`, Romanian in `Core/Localisation/ro/situr.json`.
