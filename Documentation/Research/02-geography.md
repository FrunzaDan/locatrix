# Geographic Data Strategy

The geographic reference system is the backbone of the platform: every observation must resolve to a
known geographic entity, or it is rejected and reported.

## 1. Romanian administrative hierarchy (verified against SIRUTA S1 2026)

| Level | Romanian term | Count | SIRUTA `NIV` / `TIP` | EU code |
|---|---|---|---|---|
| Country | România | 1 | — | NUTS 0 `RO` |
| Macroregion | Macroregiune | 4 | — | NUTS 1 `RO1`…`RO4` |
| Development region | Regiune de dezvoltare | 8 | `REGIUNE` column | NUTS 2 `RO11`…`RO42` |
| County + Bucharest | Județ, Municipiul București | 41 + 1 | `NIV=1`, `TIP=40` | NUTS 3 `RO111`…`RO424` |
| UAT (municipality / town / commune) | Municipiu, oraș, comună | **3,181** | `NIV=2`, `TIP` 1,2,3,4,5,9 | LAU `RO_<SIRUTA>` |
| Locality / Bucharest sector | Localitate componentă, sat, sector | ~13,755 | `NIV=3`, `TIP` 6,9,10,11,17,18,19,22,23 | — |

`TIP` codes (from the official SIRUTA legend): 40 county; 1 county-seat municipality; 2 town; 3 commune;
4 other municipality; 5 county-seat town; 6 Bucharest sector; 9 component locality that is the seat of a
municipality (also used for Bucharest as a UAT); 10, 11, 17, 18, 19, 22, 23 localities and villages.
`MED`: 1 urban, 3 rural. `SIRSUP`: parent SIRUTA code.
`LAU` is `RO_<SIRUTA>` for every UAT except three rows of 2026-S1 (checked 2026-12-03 with awk over the whole file):
16365 Dârmănești `RO__16365`, 93370 Dor Mărunt `RO93370`, 104635 Plătărești `RO104635`. Ids are therefore built
from the `SIRUTA` column (ADR-0023).

Bucharest needs special handling: county-level record `403 MUNICIPIUL BUCUREŞTI` (TIP 40, NUTS RO321),
UAT record `179132` (TIP 9, LAU `RO_179132`), and six sectors (`TIP=6`, level 3).

## 2. Identifier strategy

**Decision (ADR-0003):** every geographic entity has a stable, country-prefixed **canonical id** plus a
crosswalk of external codes.

| Level | Canonical id | Example | Why |
|---|---|---|---|
| Country | ISO 3166-1 alpha-2 | `RO` | Universal |
| NUTS 1–3 | NUTS code | `RO121` | EU-wide, unique, used by Eurostat |
| LAU (UAT) | `<CC>_<national code>` | `RO_1017` | Matches the LAU code in SIRUTA and the Eurostat LAU convention |
| Locality | `<CC>_L_<national code>` | `RO_L_1026` | Not exposed in Milestone 1 |

Crosswalk codes per entity: `siruta`, `nuts`, `lau`, `ochaPcode`, `countyCode` (SIRUTA `JUD`), plus
normalized name aliases. External datasets are matched in this order:

1. **Exact code match** (NUTS code from Eurostat, SIRUTA code from TEMPO labels).
2. **Crosswalk match** (e.g. HDX p-code → canonical via name match done once and stored).
3. **Normalized name match** within a known parent scope (e.g. county names in ANOFM).
4. **Alias table** for known irregular spellings (`MUN. BUC.`, `CARA?-SEVERIN`), versioned in code.
5. Otherwise → **unmatched**: recorded in the dataset build report, never silently dropped.

### Name normalization (implemented in the .NET pipeline)
- Unicode NFD, remove combining marks. This covers both **cedilla** `ş ţ` (U+015F/U+0163, used in SIRUTA)
  and **comma-below** `ș ț` (U+0219/U+021B, used in ANCPI/HDX). Mixing the two is the most common
  Romanian join failure.
- Upper-case (invariant), collapse whitespace, unify `-` and spaces, strip prefixes
  `JUDETUL`, `MUNICIPIUL`, `ORAS`, `COMUNA`, `SECTORUL` only when matching at a level where they're
  redundant.
- Locality names are **not unique**: there are many villages with the same name, sometimes inside the
  same county. Locality matching therefore always requires the parent (county or UAT) and prefers SIRUTA codes.

## 3. Different granularities and aggregation

- Datasets declare `geoLevels` they are published at. Observations are stored at their native level.
- **Upward aggregation** (UAT → county → region → country) is only allowed for **additive** measures
  (counts, sums). Rates, averages, and per-capita values need a weighted recomputation
  (numerator/denominator), so they are never summed. Each indicator declares `aggregation: 'sum' | 'none' | 'weighted'`.
- Hierarchy is taken from SIRUTA (`SIRSUP`, `JUD`, `NUTS`) for the selected SIRUTA edition.
- Downward disaggregation (county → UAT) is **not** done. It would create fake precision.

## 4. Historical administrative changes

- UATs are created, split, merged, or promoted (commune → town). A merger has been announced for 2028:
  Socond and Beltiug, Satu Mare county (https://informat.ro/en/current-affairs/the-socond-commune-and-the-beltiug-commune-are-being-merged-for-administrative-efficiency-106093).
  Broader reform has been discussed since 2025 (https://www.romania-insider.com/romania-psd-territorial-reorganization-january-2025).
- NUTS has versions (2016, 2021, 2024). In NUTS 2024, Romania still has 42 NUTS 3 units (verified against
  Eurostat API output).
- Strategy:
  - Geography is **versioned**: `GeographyVersion { scheme: 'SIRUTA', edition: '2026-S1' }`,
    `{ scheme: 'NUTS', edition: '2024' }`. Entities have `validFrom`/`validTo`.
  - Each dataset version records which geography edition it was matched against.
  - Change events (split/merge/rename) are stored as a `GeoChange` table in Milestone 2 (database),
    enabling harmonized time series. Milestone 1 uses the current edition only and **documents** this limitation.

## 5. Coordinate reference systems

| EPSG | Name | Use in platform |
|---|---|---|
| 4326 / CRS84 | WGS 84 lon/lat | Storage & exchange of published GeoJSON (RFC 7946 requires it) |
| 3857 | Web Mercator | Map rendering only (MapLibre does it internally) |
| 3844 | Pulkovo 1942(58) / Stereo 70 | Romanian national CRS. ANCPI downloads use it → reproject on ingest |
| 4258 | ETRS89 | INSPIRE services (ANCPI INSPIRE: EPSG:4258) |
| 3035 | ETRS89-LAEA Europe | Area and density calculations (equal-area) |

Rules: reproject everything to 4326 on ingestion. Compute areas in 3035 (or PostGIS `geography`). Never
compute areas or distances in 4326/3857 degrees or pixels. Stereo 70 ↔ ETRS89 transformations need the
right parameters (TransDatRO grid for high accuracy). For admin boundaries at choropleth scale the
standard 7-parameter transformation is enough. *Assumption to verify when ANCPI KMZ/SHP is ingested.*

## 6. Spatial joins (Milestone 2+)

- Point-in-polygon for point datasets (companies, hospitals, POIs) → UAT. Needs PostGIS (`ST_Contains`
  with GiST index) or batch processing with NetTopologySuite + STRtree.
- Zonal statistics for rasters (CLMS) → batch job, results stored as UAT-level observations.
- Addresses without coordinates (ONRC) → join by SIRUTA/locality text, not geocoding, in the first iteration.

## 7. Boundary data plan
- Milestone 1: county polygons from HDX COD-AB (ANCPI), joined to SIRUTA/NUTS by normalized name,
  simplified in the .NET pipeline (NetTopologySuite) to ~2–3 MB → static GeoJSON.
- Milestone 2: UAT polygons from the ANCPI release (CC BY 4.0), stored in PostGIS. Served as vector tiles
  (PMTiles or `ST_AsMVT`) because 3,181 detailed polygons are too large for a single GeoJSON.
- GISCO remains a QA reference (non-commercial licence).
