# Romanian & European Data Source Inventory

Research date: **2026-12-02**. Every "Verified" statement below was checked against the live
service on that date (HTTP calls from the command line, recorded in this document). Statements
marked *Assumption* or *Unverified* were not confirmed and must be checked before relying on them.

## Summary table

| Source | Access method (verified) | Formats | Geo identifiers | CORS for browser | Licence (verified where noted) | Integration effort | MVP? |
|---|---|---|---|---|---|---|---|
| **Eurostat** dissemination API | REST, JSON-stat 2.0 | JSON-stat, SDMX, TSV | NUTS 0–3 codes | Yes (`*`) | Reuse incl. commercial with source acknowledgement | Low | **Yes** |
| **INS TEMPO-Online** | Undocumented JSON API on `http://statistici.insse.ro:8077/tempo-ins/` | JSON metadata, CSV-like pivot text | County names + SIRUTA code embedded in locality labels | **No** (no CORS, HTTP only) | Attribution required; formal reuse terms unclear | Medium | **Yes** (via pipeline) |
| **data.gov.ro** (CKAN) | CKAN Action API v3 | CSV, XLSX, JSON, XML, KMZ, SHP (per dataset) | Varies per publisher | Yes (`*`) | Mostly CC BY 4.0, older OGL-ROU-1.0 | Low (API) / Medium–High (content) | **Yes** |
| **SIRUTA** (INS, via data.gov.ro) | CSV download | CSV (UTF-8 BOM, `;`) | SIRUTA, NUTS3, LAU | Yes | CC BY 4.0 | Low | **Yes** (reference) |
| **ANOFM** registered unemployment (via data.gov.ro) | Monthly CKAN packages | CSV (`;`, RO number format) | County *names* only | Yes | CC BY 4.0 | Medium (name matching) | **Yes** |
| **ONRC** company register (via data.gov.ro) | Periodic CKAN packages | CSV, ~700 MB main file | Address text, county | Yes | CC BY 4.0 | High (volume) | No (Milestone 2+) |
| **HDX COD-AB Romania** (ANCPI boundaries) | CKAN API / file download | GeoJSON, SHP, GDB | OCHA p-codes + names | n/a (build time) | CC BY-IGO (commercial use allowed) | Low | **Yes** (county boundaries) |
| **ANCPI** UAT boundaries (ArcGIS FeatureServer `AUAdministrativeUnitRomania`, linked from data.gov.ro) | REST query, paged | GeoJSON (`outSR=4326`) | SIRUTA (`nationalCode`, verified) | Yes (`*`) | CC BY 4.0 (verified) | Medium (slow full-resolution download, some invalid polygons) | **Yes** (UAT boundaries, ADR-0011) |
| **School network** (Ministry of Education, via data.gov.ro) | Yearly CKAN package `retea-scolara-<year>` | XLSX | SIRUTA of each unit's locality | Yes | CC BY 4.0 | Low | **Yes** (education units per UAT) |
| **Protected natural areas** (Ministry of Environment, via data.gov.ro `arii-naturale-protejate-romania`) | CKAN package, one GeoPackage | GPKG (SQLite), 75.5 MB, EPSG:4258 | Polygons, site codes | n/a (build time) | CC BY 4.0 (verified) | Medium (SQLite reader, overlaps) | **Yes** (overlay + % of UAT, ADR-0013) |
| **ANM climate data** (data.gov.ro `climatologie-statii`, odp.meteoromania.ro) | Bulk zips per station-year; EDR API for station locations | CSV (daily), GeoJSON | WIGOS station id, coordinates | n/a (build time) | CC BY 4.0 (verified) | Medium (141 files a year) | **Yes** (weather station overlay) |
| **ANPM air quality, dataflow D** (data.gov.ro `calitate-aer-metode-de-evaluare`) | Yearly XML resource | AQD/INSPIRE GML, 14 MB | Station coordinates (EPSG:4326, lat-lon) | n/a | CC BY 4.0 (verified) | Medium (GML; contains personal contact data, not read) | **Yes** (station overlay) |
| **ANPM air quality, dataflow E1a** (data.gov.ro `calitate-aer-date-de-evaluare-primare-validate-si-date-de-evaluare-primare-actualizate`) | Yearly XML resource (2021–2024) | AQD O&M GML, 117–358 MB (2024: 152 MB, 453 series) | Sampling point ids, joined to stations through dataflow D | n/a (build time) | CC BY 4.0 (verified) | Medium (streamed; validity flags) | **Yes** (PM10/PM2.5/NO2/SO2/benzene annual means, ozone days, SO2/CO limit counts on the station overlay) |
| **USGS ComCat** (FDSN event service) | REST query | GeoJSON | Coordinates | Yes (`*`) | U.S. public domain for USGS-authored data (verified); events from other catalogues (ISC-GEM: CC BY-SA 3.0) excluded | Low | **Yes** (earthquake overlay) |
| **Eurostat GISCO** NUTS/LAU boundaries | File distribution API | GeoJSON, TopoJSON, SHP, GPKG, Parquet, PBF | NUTS ids, LAU ids | Yes | **Non-commercial only** (EuroGeographics) | Low | Dev/reference only |
| **geoBoundaries** ROU | REST | GeoJSON | Names only | Yes | CC BY 4.0 (ADM1/ADM2) | Medium (no codes) | No |
| **Copernicus Land (CLMS)** | Portal / download | Raster & vector | Coordinates | n/a | Free incl. commercial, attribution | High | No (later) |
| **OpenStreetMap** | Extracts (Geofabrik), Overpass | PBF, OSM XML | Coordinates, tags | n/a | ODbL (share-alike for derived DBs) | High | No (later) |
| **OpenFreeMap** basemap | Vector tile style URLs | MapLibre style JSON | n/a | Yes (`*`) | Free, attribution required, "as is" | Low | **Yes** (basemap) |

## 1. Eurostat — statistics API

- Endpoint pattern (verified):
  `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/{datasetCode}?format=JSON&lang=EN&...`
- Response is **JSON-stat 2.0** (`id`, `size`, `dimension`, `value` sparse map). Verified with
  `demo_r_pjanaggr3` (population 1 January by NUTS 3): RO111 Bihor 2020–2025 values returned, dataset
  `updated` = 2026-11-19.
- `geoLevel=nuts3` filter works; returns **42 Romanian NUTS 3 regions** (RO111 … RO424), including
  **RO321 București** and **RO322 Ilfov** as separate NUTS 3 units under RO32 București-Ilfov (NUTS 2024).
- Verified NUTS 3 datasets useful for Romania:
  - `demo_r_pjanaggr3`: population by broad age group, sex. Annual. 2014–2025 available.
  - `nama_10r_3gdp`: GDP at current market prices by NUTS 3 (unit `EUR_HAB` verified, 2018–2024 returned).
- NUTS 2 only (not county level): `lfst_r_lfu3rt` unemployment rate (verified, updated 2026-10-30).
- **CORS**: `Access-Control-Allow-Origin: *` (verified). The browser could call it directly.
- **Licence**: Eurostat copyright notice (https://ec.europa.eu/eurostat/help/copyright-notice):
  *"Reuse of statistical data, metadata, publications … for commercial or non-commercial purposes is
  authorised provided the source is acknowledged."* Exception: data belonging to sources other than
  Eurostat. Attribution: "Source: Eurostat" + dataset code.
- Update frequency: per dataset (regional demographic data annually; the API exposes `updated`).
- Docs: https://ec.europa.eu/eurostat/web/user-guides/data-browser/api-data-access/api-introduction

## 2. INS TEMPO-Online (statistici.insse.ro)

- Official UI: https://statistici.insse.ro/tempoins/ — exports CSV/XLS manually.
- **No officially documented API.** The UI is backed by a JSON service that we verified directly:
  - Catalogue: `GET http://statistici.insse.ro:8077/tempo-ins/matrix/matrices?lang=ro` → list of
    `{name, code, ...}` (verified 200, `application/json`).
  - Matrix metadata: `GET http://statistici.insse.ro:8077/tempo-ins/matrix/{code}` → dimensions,
    options (`nomItemId`, `parentId`), `ultimaActualizare`, `periodicitati`, methodology.
    Verified for `POP107D` (population by domicile, 1 January, by age, sex, county, **locality/UAT**,
    1992–2025; last update 02-10-2026).
  - Data: `POST http://statistici.insse.ro:8077/tempo-ins/pivot` with body
    `{"language":"ro","encQuery":"<opt ids per dim, ':' separated, ',' within dim>","matCode":"POP107D","matMaxDim":6,"matUMSpec":0,"matRegJ":0}`
    → **comma-separated text** (header row + rows). Verified.
- Locality options are labelled `"<SIRUTA> <NAME>"` (e.g. `1017 MUNICIPIUL ALBA IULIA`) and carry
  `parentId` = county option id → direct SIRUTA join is possible.
- **Constraints (verified)**: HTTP only (HTTPS on port 8077 fails), **no CORS headers**. A browser app
  served over HTTPS cannot call it (mixed content + CORS). → must be fetched server-side / at build time.
- Community clients exist (R package `rTempo`, https://www.revistadestatistica.ro/2017/11/rtempo-an-r-package-to-access-the-tempo-online-database;
  a QGIS plugin; https://ins.gov2.ro/llms.txt describes the same endpoints). Third-party, not official.
- **Licence (partially verified)**: INS re-use page (https://insse.ro/cms/en/content/re-use-ess-statistics)
  asks that the source be quoted precisely (survey title, year) and routes reuse requests to
  `datestat@insse.ro` under Law 109/2007. Printed publications carry "reproduction forbidden without
  consent" notices. *Assumption*: aggregated TEMPO figures may be reused with precise attribution; INS
  datasets republished on data.gov.ro carry CC BY 4.0. Law 179/2022 (art. 2) defines reuse as commercial or
  non-commercial. **Commercial use set to allowed on 2026-12-02** by the owner's decision (an official source
  says the data is public and reusable); INS's written reply is still awaited (risk R-03, mitigated):
  [06-ins-reuse-request.md](06-ins-reuse-request.md).
- Risk: undocumented API may change without notice → connector must validate response shape and fail loudly.
- **More UAT matrices (verified 2026-12-02, built)**, all laid out "category, county, locality, year, unit":
  `LOC104B` dwellings completed by source of funding (updated 21-07-2026, 1990–2025, 3,162 localities listed);
  `TUR104E` tourist arrivals and `TUR105E` overnight stays by type of accommodation (updated 08-04-2026, 2001–2025,
  1,549 localities: only those with accommodation of at least 5 bed places); `SCL103D` school population by level
  of education (updated 01-09-2026, 1992–2025, 3,182 localities). Each county has a `TOTAL` locality option, and
  county `TOTAL` + locality `TOTAL` gives the national value.
- **The pivot leaves zero values out** (verified on all three: no row is ever 0, and in every county checked the
  `TOTAL` row equals the sum of the locality rows returned). The 2025 tourism rows of Alba and Tulcea do not add up
  to their totals (INS: territorial offices may revise locality values for the last year without changing totals).
- `70049 CERNELE` (Dolj) is still listed in `LOC104B` and `SCL103D` but is a village of Craiova in SIRUTA
  (now 70058); it has no values since 2015.

## 3. data.gov.ro (national open data portal)

- CKAN; Action API verified: `https://data.gov.ro/api/3/action/package_search`, `package_show`,
  `license_list`. **5,275 datasets** at research time.
- CORS `*` on API and resource downloads (verified).
- Licences in use (verified via `license_list`): `CC-BY-4.0` dominant for recent datasets;
  `uk-ogl` id is displayed as **OGL-ROU-1.0** (Open Government Licence Romania, https://data.gov.ro/pages/licence),
  which permits commercial reuse with attribution (per data.europa.eu summary — *licence text not re-read*);
  some datasets are `notspecified` → **must be excluded** until clarified.
- Quality varies by publisher: irregular package names, inconsistent column headers, XLS/DOC files,
  encoding damage (see ANOFM). Each dataset needs its own parser + validation.

### 3.1 SIRUTA (INS)
- Packages `siruta-2023`, `siruta-2024`, `siruta-2025`, `siruta_s1-2026` (verified; S1 2026 modified 2026-08-11), CC BY 4.0.
- `siruta_s1_2026.csv`: UTF-8 with BOM, `;` separator, CRLF, **16,978 rows**. Columns:
  `SIRUTA;DENLOC;CODP;JUD;SIRSUP;TIP;NIV;MED;REGIUNE;FSJ;NUTS;LAU`.
- Contains **NUTS3 code** and **LAU code** (`RO_1017`) per UAT → this is the crosswalk between national
  (SIRUTA) and European (NUTS/LAU) identifiers. Details in [02-geography.md](02-geography.md).
- Published twice yearly (S1/S2 naming) — *Assumption* based on file names.

### 3.2 ANOFM — registered unemployment
- Organisation `agentia-nationala-pentru-ocuparea-fortei-de-munca`; 196 packages; monthly
  "Șomajul înregistrat – {lună} {an}" packages from 2019 to 2026 (latest seen: iunie 2026), CC BY 4.0.
- Each package has 4 CSVs: rate (`rata.csv`), residence area, age groups, education level.
- `rata.csv` verified: `;` separated, Romanian number formatting (`5.942` = 5942, `3,90` = 3.90),
  **county names, not codes**, with defects: `CARA?-SEVERIN` (lost diacritic), `MUN. BUC.`,
  `BISTRITA NASAUD`, trailing spaces, a `Total` row, many empty trailing rows.
- Package names are irregular (`somajul-inregistrat-dcembrie-2021`, `-sepembrie-2019`, `-mai2020`) and
  some months are missing (e.g. no `ianuarie-2025`, `mai-2025`). → discover via search + parse period from
  title; report gaps explicitly.
- Publishing lag: ~1–2 months (June 2026 published August 2026).
- Found while building (verified in the raw files): a second layout with `,` separator and English numbers
  (`"5,320"`, `3.37`); `SATU M.` abbreviation; the May 2019 package carries a residence-area file instead of
  the rate file; and **2019-02 → 2019-11 files repeat the national rate on every county row** (counts are
  correct). The pipeline rejects county rates that are identical across all counties and reports the month.

### 3.3 ONRC — trade register
- `firme-DD-MM-YYYY` packages, roughly monthly, CC BY 4.0 (verified). Resources: `OD_FIRME.CSV`
  (**~697 MB**), `OD_CAEN_AUTORIZAT.CSV` (~439 MB), `OD_STARE_FIRMA.CSV`, representatives, plus
  `nomenclatoare-*` code lists.
- Contains personal data (legal representatives) → GDPR review required even though published openly.
- Too large for browser processing; needs streaming ingestion + database → **Milestone 2+**.

### 3.4 Other data.gov.ro datasets checked
- Health: `acreditarea-unitatilor-sanitare-2025` (CSV/JSON/XLSX), `unitati-cu-paturi` (INSP).
- Tourism: INS monthly accommodation statistics (CSV, 2019–2021 packages found).
- Hydrography: Apele Române SHP (2026).
- Census 2021 (RPL2021): **not found** by search on data.gov.ro; available on INS/TEMPO and
  https://www.recensamantromania.ro/ (*not verified in this research*).

## 4. Administrative boundaries

| Source | Levels | Identifiers | Licence | Notes |
|---|---|---|---|---|
| HDX `cod-ab-rou` (ANCPI, OCHA) https://data.humdata.org/dataset/cod-ab-rou | adm0, adm1 (8 dev. regions), adm2 (42 counties) | p-codes (`RO001047`), names with ș/ț | CC BY-IGO | Valid 2022-04-27, reviewed 2024-12-18; GeoJSON 19.8 MB (adm2) |
| ANCPI via data.gov.ro `unitati-administrativ-teritoriale-27-07-2020` | counties, UAT (2nd order), localities? (3rd order) | *Unverified* (field description XLS) | CC BY 4.0 | KMZ 26 MB (2nd), 174 MB (3rd) |
| ANCPI INSPIRE Administrative Units (geoportal.ancpi.ro, ATOM) | UAT | INSPIRE ids | CC BY 4.0 per INSPIRE metadata | EPSG:4258; *download not tested* |
| ANCPI FeatureServer `AUAdministrativeUnitRomania` layer 1 (used, ADR-0011) | UAT (3,186 polygons incl. 6 Bucharest sectors) | SIRUTA (`nationalCode`) | CC BY 4.0 | Verified 2026-12-02; see 05-gods-eye.md §4.1 |
| GISCO NUTS 2024 | NUTS 0–3 | NUTS_ID | **Non-commercial** ("the data will not be used for commercial purposes"; © EuroGeographics) | 1:1M–1:60M, many formats |
| GISCO LAU 2011–2024 | LAU | LAU_ID | **Non-commercial** | LAU 2024 01M GeoJSON = 150 MB (EU-wide) |
| geoBoundaries ROU ADM2 | 3,235 units | names only | CC BY 4.0 | 195 MB; no SIRUTA → ambiguous joins |

Conclusion: **ANCPI-derived boundaries** (HDX for counties; the ANCPI feature service for municipalities,
ADR-0011) are the only verified option compatible with commercial SaaS use. GISCO stays a
development/QA reference. See ADR-0004.

## 5. Copernicus Land Monitoring Service
- Data policy (https://land.copernicus.eu/en/data-policy, FAQ): free for all users, **commercial use
  permitted**, users must inform the public of the source.
- Products: CORINE Land Cover, Urban Atlas, imperviousness, etc. Raster/vector, large.
- Value: environment/land-use indicators via zonal statistics per UAT → needs spatial processing
  (PostGIS or batch). **Later milestone.**

## 6. OpenStreetMap
- ODbL: commercial use allowed; attribution required; **share-alike applies to publicly used derivative
  databases**; "produced works" (rendered maps) may use other licences
  (https://osmfoundation.org/wiki/Licence_and_Legal_FAQ, https://wiki.openstreetmap.org/wiki/Open_Data_License/Use_Cases).
- Use cases: POIs (schools, hospitals, transport), road network accessibility. Mixing OSM-derived tables
  with proprietary/user data needs licence review per feature.
- Basemap: **OpenFreeMap** (https://openfreemap.org, ToS https://openfreemap.org/tos/) — no key, CORS `*`
  (verified), attribution mandatory (MapLibre shows it automatically), provided "as is" with no SLA →
  acceptable for MVP, plan self-hosted PMTiles for production (risk R-06).

## 7. Recommended MVP datasets (Milestone 1)

Chosen for verified access, commercial-compatible licence, geographic + temporal dimensions, and
coverage of different integration challenges:

| # | Dataset | Source | Geo level | Time | Why |
|---|---|---|---|---|---|
| 1 | Population on 1 January (total) | Eurostat `demo_r_pjanaggr3` | NUTS 3 (42) | Annual 2014–2025 | Clean coded API; baseline denominator |
| 2 | GDP per inhabitant (EUR) | Eurostat `nama_10r_3gdp` | NUTS 3 | Annual 2000–2024 | Economic indicator; correlation demo |
| 3 | Registered unemployment (count, rate, by sex) | ANOFM via data.gov.ro | County (name-matched) | Monthly 2019–2026 | Real-world messy CSV; name matching |
| 4 | Population by domicile per UAT | INS TEMPO `POP107D` | UAT (≈3,181), aggregated to county | Annual | Municipality granularity; SIRUTA join; aggregation |
| R1 | SIRUTA register | INS via data.gov.ro | county / UAT / locality | Semi-annual | Geographic backbone |
| R2 | County boundaries | HDX COD-AB (ANCPI) | county | 2022 | Commercial-compatible polygons |
| R3 | UAT boundaries | ANCPI FeatureServer | UAT (3,181 after the Bucharest merge) | current | God's Eye municipality fill |
| 5 | Education units per UAT | Ministry of Education school network via data.gov.ro | UAT, summed to county | Per school year | First count dataset joined by locality SIRUTA |

## 8. Candidate datasets for later milestones
- Census 2021 by UAT (TEMPO / recensamantromania.ro) — demographics, housing, education.
- TEMPO: doctors per county. (Dwellings completed, tourism and school population are built, §2.)
- ONRC companies by CAEN and county (requires DB pipeline).
- Health units (ANMCS), hospital beds (INSP).
- CLMS CORINE land cover shares per UAT.
- OSM POI densities per UAT (licence review).
- More candidates, verified 2026-12-02, and how to put them all on one zoomable map: [05-gods-eye.md](05-gods-eye.md).
  Notably the ANCPI UAT boundaries are now on an ArcGIS FeatureServer with SIRUTA codes and GeoJSON output.

## Sources
- https://data.gov.ro/api/3/action/package_search (verified)
- https://data.gov.ro/pages/licence
- https://data.europa.eu/en/news-events/news/exploring-romanian-open-data-portal-empowering-transparency-and-innovation
- https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/demo_r_pjanaggr3 (verified)
- https://ec.europa.eu/eurostat/help/copyright-notice
- https://ec.europa.eu/eurostat/web/gisco/geodata/statistical-units (licence clauses)
- https://gisco-services.ec.europa.eu/distribution/v2/ (verified file listings)
- http://statistici.insse.ro:8077/tempo-ins/matrix/POP107D (verified)
- https://insse.ro/cms/en/content/re-use-ess-statistics
- https://data.humdata.org/dataset/cod-ab-rou (verified via API)
- https://www.geoboundaries.org/api/current/gbOpen/ROU/ALL/ (verified)
- https://land.copernicus.eu/en/data-policy
- https://osmfoundation.org/wiki/Licence_and_Legal_FAQ
- https://openfreemap.org/tos/
