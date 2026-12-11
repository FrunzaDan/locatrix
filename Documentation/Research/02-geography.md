# Geography: Romanian hierarchy, codes and coordinate systems

Every observation must resolve to a known place, or it is rejected and reported. Ids and matching order: ADR-0003
(amended by ADR-0023). Boundaries: ADR-0004 (counties), ADR-0011 (UATs), ADR-0016 (tiles). How the code does it:
`ai_docs/geography.md`.

## Hierarchy (verified against SIRUTA 2026-S1)

| Level | Romanian term | Count | SIRUTA `NIV` / `TIP` | EU code |
|---|---|---|---|---|
| Country | România | 1 | — | NUTS 0 `RO` |
| Macroregion | Macroregiune | 4 | — | NUTS 1 `RO1`…`RO4` |
| Development region | Regiune de dezvoltare | 8 | `REGIUNE` column | NUTS 2 `RO11`…`RO42` |
| County + Bucharest | Județ, Municipiul București | 41 + 1 | `NIV=1`, `TIP=40` | NUTS 3 `RO111`…`RO424` |
| UAT | Municipiu, oraș, comună | 3,181 | `NIV=2`, `TIP` 1,2,3,4,5,9 | LAU `RO_<SIRUTA>` |
| Locality / Bucharest sector | Localitate componentă, sat, sector | ~13,755 | `NIV=3`, `TIP` 6,9,10,11,17,18,19,22,23 | — |

- `TIP` (official SIRUTA legend): 40 county; 1 county-seat municipality; 2 town; 3 commune; 4 other municipality;
  5 county-seat town; 6 Bucharest sector; 9 component locality that is the seat of a municipality (also Bucharest as a
  UAT); 10, 11, 17, 18, 19, 22, 23 localities and villages. `MED`: 1 urban, 3 rural. `SIRSUP`: parent SIRUTA code.
- Source defect: `LAU` is `RO_<SIRUTA>` for every UAT except three rows of 2026-S1 (checked 2026-12-03 over the whole
  file): 16365 Dârmănești `RO__16365`, 93370 Dor Mărunt `RO93370`, 104635 Plătărești `RO104635`. Ids are therefore
  built from the `SIRUTA` column (ADR-0023).
- Bucharest: county record `403 MUNICIPIUL BUCUREŞTI` (TIP 40, NUTS RO321), UAT record `179132` (TIP 9, LAU
  `RO_179132`), six sectors (`TIP=6`, level 3).
- NUTS 2024 still has 42 Romanian NUTS 3 units (checked against the Eurostat API).

## Matching rules
- Diacritics: Unicode NFD and drop combining marks. This covers cedilla `ş ţ` (U+015F/U+0163, used in SIRUTA) and
  comma-below `ș ț` (U+0219/U+021B, used in ANCPI/HDX). Mixing the two is the most common Romanian join failure.
- Upper-case, collapse whitespace, unify `-` and spaces; strip `JUDETUL`, `MUNICIPIUL`, `ORAS`, `COMUNA`, `SECTORUL`
  only at a level where they are redundant.
- Locality names are not unique, even inside one county: locality matching always needs the parent and prefers
  SIRUTA codes.

## Aggregation
- Datasets are stored at their native level. Summing up the levels (UAT → county → region → country) is allowed only
  for additive values (spec `aggregation: "sum"`); rates and ratios (`"none"`) are recomputed from numerator and
  denominator, never summed.
- No downward disaggregation (county → UAT): it would invent precision.

## Administrative changes
- UATs are created, split, merged or promoted. Announced: Socond and Beltiug (Satu Mare) merge in 2028
  (https://informat.ro/en/current-affairs/the-socond-commune-and-the-beltiug-commune-are-being-merged-for-administrative-efficiency-106093);
  broader reform discussed since 2025 (https://www.romania-insider.com/romania-psd-territorial-reorganization-january-2025).
- The pipeline uses the current SIRUTA edition only; ids published before stay as `formerIds` (ADR-0023).

## Coordinate reference systems

| EPSG | Name | Use |
|---|---|---|
| 4326 / CRS84 | WGS 84 lon/lat | Published GeoJSON (RFC 7946) |
| 3857 | Web Mercator | Map rendering only (MapLibre) |
| 3844 | Pulkovo 1942(58) / Stereo 70 | Romanian national CRS; ANCPI data; reproject on ingest |
| 4258 | ETRS89 | INSPIRE services (ANCPI, IGSU FileGDB, protected sites) |
| 3035 | ETRS89-LAEA Europe | Equal-area: areas and densities |

Reproject to 4326 on ingest; compute areas in an equal-area system, never in 4326/3857 degrees or pixels. Stereo 70 ↔
ETRS89 needs the right parameters (TransDatRO grid for high accuracy); the 7-parameter transform is enough for
boundaries at choropleth scale.
