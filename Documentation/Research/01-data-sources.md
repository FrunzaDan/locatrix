# Romanian & European Data Source Inventory

Research date: **2026-12-02**. Every "Verified" statement below was checked against the live
service on that date (HTTP calls from the command line, recorded in this document). Statements
marked *Assumption* or *Unverified* were not confirmed and must be checked before relying on them.

## Summary table

| Source | Access method (verified) | Formats | Geo identifiers | CORS for browser | Licence (verified where noted) | Integration effort | MVP? |
|---|---|---|---|---|---|---|---|
| **Eurostat** dissemination API | REST, JSON-stat 2.0 | JSON-stat, SDMX, TSV | NUTS 0–3 codes | Yes (`*`) | Reuse incl. commercial with source acknowledgement | Low | **Yes** |
| **INS TEMPO-Online** | Undocumented JSON API on `http://statistici.insse.ro:8077/tempo-ins/` | JSON metadata, CSV-like pivot text | County names + SIRUTA code embedded in locality labels | **No** (no CORS, HTTP only) | Attribution required; formal reuse terms unclear | Medium | **Yes** (via pipeline) |
| **INS census 2021 (RPL2021)** final results, recensamantromania.ro (§2.1) | Static file links on the results page | XLS (BIFF8) / XLSX tables, 0.2–0.8 MB | County and UAT *names* (table 1.03); SIRUTA in table 1.22 | n/a (build time) | No licence on the site; INS reuse terms; commercial use **allowed** (owner's decision, 2026-12-02) | Low–Medium (.xls reader, name matching) | **Yes** (age groups per UAT) |
| **data.gov.ro** (CKAN) | CKAN Action API v3 | CSV, XLSX, JSON, XML, KMZ, SHP (per dataset) | Varies per publisher | Yes (`*`) | Mostly CC BY 4.0, older OGL-ROU-1.0 | Low (API) / Medium–High (content) | **Yes** |
| **SIRUTA** (INS, via data.gov.ro) | CSV download | CSV (UTF-8 BOM, `;`) | SIRUTA, NUTS3, LAU | Yes | CC BY 4.0 | Low | **Yes** (reference) |
| **ANOFM** registered unemployment (via data.gov.ro) | Monthly CKAN packages | CSV (`;`, RO number format) | County *names* only | Yes | CC BY 4.0; Aug 2018 and Jan 2019 – May 2020 under OGL-ROU-1.0 (§3.2) | Medium (name matching) | **Yes** |
| **ONRC** company register (via data.gov.ro) | Periodic CKAN packages | CSV, ~700 MB main file | Address text, county | Yes | CC BY 4.0 | High (volume) | No (Milestone 2+) |
| **HDX COD-AB Romania** (ANCPI boundaries) | CKAN API / file download | GeoJSON, SHP, GDB | OCHA p-codes + names | n/a (build time) | CC BY-IGO (commercial use allowed) | Low | **Yes** (county boundaries) |
| **ANCPI** UAT boundaries (ArcGIS FeatureServer `AUAdministrativeUnitRomania`, linked from data.gov.ro) | REST query, paged | GeoJSON (`outSR=4326`) | SIRUTA (`nationalCode`, verified) | Yes (`*`) | CC BY 4.0 (verified) | Medium (slow full-resolution download, some invalid polygons) | **Yes** (UAT boundaries, ADR-0011) |
| **School network** (Ministry of Education, via data.gov.ro) | Yearly CKAN package `retea-scolara-<year>` | XLSX | SIRUTA of each unit's locality | Yes | CC BY 4.0 | Low | **Yes** (education units per UAT) |
| **National exam results** (Ministry of Education, via data.gov.ro: Evaluarea Națională, Bacalaureat sessions 1 and 2; §3.9) | Yearly CKAN packages (`rezultate_evaluare_2026`, `rezultate_bacalaureat_2026`, `rezultate-bacalaureat-sesiunea-i-2014`…) | XLSX, CSV (UTF-8/UTF-16; `;`, tab, `,`), ODS; 5–320 MB; one pseudonymised row per candidate | SIIIR school code → school network → SIRUTA; SIIIR prefix → county | n/a (build time) | CC BY 4.0 or OGL-ROU-1.0, read per package (verified 2026-12-03) | Medium (streamed readers; privacy rule, ADR-0020) | **Yes** (EN 2014–2026, 2014 county only; Bac session 1 2014–2026, session 2 2014, 2016–2025; 2015 session 2 not one-to-one, §3.9) |
| **Protected natural areas** (Ministry of Environment, via data.gov.ro `arii-naturale-protejate-romania`) | CKAN package, one GeoPackage | GPKG (SQLite), 75.5 MB, EPSG:4258 | Polygons, site codes | n/a (build time) | CC BY 4.0 (verified) | Medium (SQLite reader, overlaps) | **Yes** (overlay + % of UAT, ADR-0013) |
| **Natural risk zones** (IGSU, RORISK 2016–2017, via data.gov.ro `zone-de-risc-natural`) | CKAN package, one zipped Esri File Geodatabase | FileGDB v10, 966 MB zip, EPSG:4258 | Polygons only (no SIRUTA: joins are spatial) | n/a (build time) | CC BY 4.0 (verified) | High (own FileGDB reader, 114 M flood vertices; ADR-0017) | **Yes**, floods only (tiled overlay + % of UAT) |
| **ANM climate data** (data.gov.ro `climatologie-statii`, odp.meteoromania.ro) | Bulk zips per station-year; EDR API for station locations | CSV (daily), GeoJSON | WIGOS station id, coordinates | n/a (build time) | CC BY 4.0 (verified) | Medium (141 files a year) | **Yes** (weather station overlay) |
| **ANPM air quality, dataflow D** (data.gov.ro `calitate-aer-metode-de-evaluare`) | Yearly XML resource | AQD/INSPIRE GML, 14 MB | Station coordinates (EPSG:4326, lat-lon) | n/a | CC BY 4.0 (verified) | Medium (GML; contains personal contact data, not read) | **Yes** (station overlay) |
| **ANPM air quality, dataflow E1a** (data.gov.ro `calitate-aer-date-de-evaluare-primare-validate-si-date-de-evaluare-primare-actualizate`) | Yearly XML resource (2021–2024) | AQD O&M GML, 117–358 MB (2024: 152 MB, 453 series) | Sampling point ids, joined to stations through dataflow D | n/a (build time) | CC BY 4.0 (verified) | Medium (streamed; validity flags) | **Yes** (PM10/PM2.5/NO2/SO2/benzene annual means, ozone days, SO2/CO limit counts on the station overlay) |
| **Local budget execution** (MDLPA, via data.gov.ro `politici-fiscale-si-bugetare-locale`, §3.5) | CKAN package, one XLSX per year | XLSX, 3.1 MB, 47 sheets | SIRUTA code + name per UAT row | n/a (build time) | CC BY 4.0 (verified 2026-12-03) | Medium (sheet layout, header checks, Bucharest sectors) | **Yes** (revenue, own revenue, expenditure per UAT, 2024) |
| **USGS ComCat** (FDSN event service) | REST query | GeoJSON | Coordinates | Yes (`*`) | U.S. public domain for USGS-authored data (verified); events from other catalogues (ISC-GEM: CC BY-SA 3.0) excluded | Low | **Yes** (earthquake overlay) |
| **Eurostat GISCO** NUTS/LAU boundaries | File distribution API | GeoJSON, TopoJSON, SHP, GPKG, Parquet, PBF | NUTS ids, LAU ids | Yes | **Non-commercial only** (EuroGeographics) | Low | Dev/reference only |
| **geoBoundaries** ROU | REST | GeoJSON | Names only | Yes | CC BY 4.0 (ADM1/ADM2) | Medium (no codes) | No |
| **Copernicus Land (CLMS)** | Portal / download | Raster & vector | Coordinates | n/a | Free incl. commercial, attribution | High | No (later) |
| **OpenStreetMap** (Geofabrik daily Romania extract, §6) | File download (`romania-latest.osm.pbf`, 334,556,644 bytes on 2026-12-02) | PBF (own reader, ADR-0018) | Coordinates, tags | n/a (build time) | ODbL 1.0 (share-alike for derived DBs; separate artifacts, ADR-0018) | Medium (3-pass read, ~25 s) | **Yes** (pharmacies, transport stops, hospitals, clinics, doctors, schools, kindergartens, supermarkets, fuel and EV charging per UAT and per 10,000; distance to the nearest hospital and pharmacy, ADR-0036) |
| **OpenFreeMap** basemap | Vector tile style URLs | MapLibre style JSON | n/a | Yes (`*`) | Free, attribution required, "as is" | Low | **Yes** (basemap) |
| **DRPCIV registered vehicle fleet** (data.gov.ro `parc-auto-romania`, §3.6) | Yearly CSV pair per CKAN package resource (fleet; fleet with fuel); yearly Excel workbook 2012–2023 | CSV, ~22 MB each, ',' or ';', UTF-8 or Latin-1; XLS/XLSX up to 160 MB | County *names* (no diacritics, "DIMBOVITA", "VILCEA") | n/a (build time) | OGL-ROU-1.0 (`uk-ogl`, verified 2026-12-03); commercial use allowed, C1 attribution sentence | Medium (size, layout variants) | **Yes** (vehicles, cars per county 2012–2025, electric/hybrid 2015–2025; cars by age and fuel 2012–2023) |
| **Ministry of Health hospitals and beds** (data.gov.ro `spitale-unitati-paturi`, §3.7) | .xls table per year (2014, 2024), unit lists (2015, 2018), one file per county (2016), yearbook tables 103–110 | XLS (BIFF8) | County names, abbreviated ("Caraş-S.", "Caraş-Sev.", "M.Bucureşti") | n/a (build time) | CC BY 4.0 (2024) and OGL-ROU-1.0 (older packages), verified 2026-12-03 | Low | **Yes** (hospitals, beds per county 2014/2015/2016/2018/2020–2022 (INSP, §3.12)/2024; health units 1970–2014) |
| **CNAS outpatient specialist doctors per CAS** (data.gov.ro `date-statistice-cnas`, §3.8) | Quarterly .xlsx tables (doctors per CAS; family doctors' income by list size; outpatient doctors' income by specialty) | XLSX, ~20 KB | CAS names (= counties, "BISTRITA", "CARAS") + the national AOPSNAJ house | n/a (build time) | CC BY 4.0 (verified 2026-12-03) | Low | **Yes** (outpatient doctors 2021-Q1 – 2026-Q2; family doctors and their mean income 2021-Q1 – 2026-Q2; outpatient specialists' mean income 2023-Q2 – 2026-Q2) |
| **ANMCS hospital accreditation** (data.gov.ro `acreditarea-unitatilor-sanitare[-YYYY]`, §3.10) | One CKAN package per December list (2018, 2020–2025) | XLSX (CSV text encoding broken), 60–180 KB | County *names* (many spellings); free-text addresses | n/a (build time) | CC BY 4.0 (2020–2025), OGL-ROU-1.0 (2018), verified 2026-12-04 | Low | **Yes** (hospitals by category per county 2018, 2020–2025) |
| **CNAS contracted providers** (data.gov.ro `lista-furnizori`, `denumire-furnizori-de-servicii-medicale-pe-specialitati-si-judete`, §3.11) | One .xls per type of contract and date | XLS (BIFF8), one .xlsx; up to 2 MB | House code `CAS-XX` (+ name); 2022 lists also a locality | n/a (build time) | CC BY 4.0 (verified 2026-12-04) | Low | **Yes** (12 provider types per county on 31.03.2024/2025/2026) |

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
- **Regional tables built (ADR-0035, codes checked live 2026-12-04, every year from the start shown, `freq=A`)**, all as
  `eurostat-regional` specs in `Countries/RO/Specs/`:

  | Dataset | Table | Levels | Years | Indicators (breakdowns) |
  |---|---|---|---|---|
  | `ro-gva-nuts3` | `nama_10r_3gva` | NUTS 3, 2, 0 | 2000–2024 | 30 (15 NACE × CP_MEUR, CP_MNAC) |
  | `ro-employment-nuts3` | `nama_10r_3empers` | NUTS 3, 2, 0 | 2000–2024 | 45 (15 NACE × EMP, SAL, SELF; thousands) |
  | `ro-population-change-nuts3` | `demo_r_gind3` | NUTS 3, 2, 0 | 2000–2026 | 11 (1 January, births, deaths, changes, rates; changes may be negative) |
  | `ro-population-structure-nuts3` | `demo_r_pjanind3` | NUTS 3, 2, 0 | 2014–2025 | 54 (shares, median age, dependency ratios) |
  | `ro-fertility-nuts3` | `demo_r_find3` | NUTS 3, 2, 0 | 2013–2024 | 3 |
  | `ro-life-expectancy-nuts2` | `demo_r_mlifexp` | NUTS 2, 0 | 1990–2024 | 6 (sex × at birth, at 65) |
  | `ro-infant-mortality-nuts2` | `demo_r_minfind` | NUTS 2, 0 | 1990–2024 | 1 |
  | `ro-educational-attainment-nuts2` | `edat_lfse_04` | NUTS 2, 0 | 2000–2025 | 72 (6 ISCED groups × 4 ages × 3 sexes) |
  | `ro-early-leavers-nuts2` | `edat_lfse_16` | NUTS 2, 0 | 2000–2025 | 3 |
  | `ro-neet-nuts2` | `edat_lfse_22` | NUTS 2, 0 | 2000–2025 | 12 |
  | `ro-unemployment-lfs-nuts2` | `lfst_r_lfu3rt` | NUTS 2, 0 | 1999–2025 | 39 |
  | `ro-employment-rate-nuts2` | `lfst_r_lfe2emprt` | NUTS 2, 0 | 1999–2025 | 36 |
  | `ro-poverty-risk-nuts2` | `ilc_li41` | NUTS 2, 0 | 2007–2025 | 1 |
  | `ro-poverty-social-exclusion-nuts2` | `ilc_peps11n` | NUTS 2, 0 | 2015–2025 | 1 |
  | `ro-rd-expenditure-nuts2` | `rd_e_gerdreg` | NUTS 2, 0 | 1991–2024 | 25 (5 sectors × 5 units) |
  | `ro-household-income-nuts2` | `nama_10r_2hhinc` | NUTS 2, 0 | 2000–2023 | 32 |

  Density by NUTS 3 (`demo_r_d3dens`) was not added: `ro-population-density` covers every county and UAT. Status codes
  that combine a break with another flag (`be`, `bu`) count as series breaks. Values checked independently on
  2026-12-04 (curl, own JSON-stat reader): life expectancy 2023 RO11 76.5, RO32 77.6; GVA 2022 RO111 5,893.31 and RO321
  67,667.05 million EUR; poverty risk 2023 RO11 14.7 %, RO32 2.1 %; population 1 January 2024 RO32 2,305,447 =
  RO321 + RO322, RO11 2,539,784 = its six counties; all equal to the published values.
- **Licence**: Eurostat copyright notice (https://ec.europa.eu/eurostat/help/copyright-notice):
  *"Reuse of statistical data, metadata, publications … for commercial or non-commercial purposes is
  authorised provided the source is acknowledged."* Exception: data belonging to sources other than
  Eurostat. Attribution: "Source: Eurostat" + dataset code. Re-read 2026-12-04 (Commission Decision of 12 December 2011).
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
  non-commercial. INS lists TEMPO-Online on data.gov.ro itself (`baza-de-date-statistice-tempo`, CC BY 4.0, verified
  2026-12-02). **Commercial use set to allowed on 2026-12-02** by the owner's decision (an official source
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
- **Wave 2 UAT matrices (verified 2026-12-02, built)**: `LOC101B` dwelling stock at 31 December by form of ownership
  (`Total` option; updated 21-07-2026, 1990–2025; INS recalculated 2021–2023 after RPL2021, so the series breaks between
  2020 (9,156,311) and 2021 (9,930,134)); `POP201D` live births and `POP206D` deaths by county and locality (no category
  dimension: 4 dimensions; updated 09-09-2026 / 08-09-2026, 1990–2025, by domicile or usual residence of the mother /
  deceased; `POP201K`/`POP206J` are the usual-residence variants, 2012–2025 only); `SAN104B` medical staff by category
  (doctors, of which family doctors, dentists, pharmacists, mid-level staff) and form of ownership, which has **no Total
  option** (public, mixed, private: Locatrix adds them up, county TOTAL rows too); updated 11-11-2026, 1990–2025; 3,178
  localities (Ciceu-Mihăiești, Dalnic, Leliceni, Spulber not listed). The pivot once answered HTTP 500 to a valid
  query during checks; the same query worked when repeated.
  `167589 GORANU` (Vâlcea) is listed in POP201D/POP206D without values since 2015, like Cernele. All county totals equal
  the sum of their localities for every year 2015–2025 (build report, 2026-12-02).
- **Wave 3 UAT matrices (verified 2026-12-03, built)**: `GOS106B` drinking-water distribution network and `GOS110A`
  public sewer network, simple length in km, one decimal (no category: 4 dimensions; both updated 27-08-2026,
  1990–2025; 2,833 / 1,807 localities listed; INS survey 5601); `SAN101B` health units by 36 unit types and form of
  ownership (public, mixed, private; **no Total**, no all-units total; updated 11-11-2026, 1995–2025: 1990–1994 only by
  county, in SAN101A; 3,176 localities); `SAN102C` beds by 17 unit/bed types and form of ownership (public, private, no
  Total; updated 06-07-2026, 1990–2025, 768 localities). On the owner's decision (2026-12-03) every category is an
  indicator, forms added up, for every year TEMPO has (spec `FirstYear`). Before 2015 a listed UAT without a row gets a
  0 only from its first row in the matrix (UATs created later have no earlier rows). Queries above 20,000 cells are
  split by category, then year (SAN101B: 673 pivot queries, about 16 minutes at 1.2 s spacing). **The pivot writes a
  comma inside a label as a space** ("In spitale  inclusiv …"): categories are matched by normalised name. Every county
  TOTAL equals the sum of its localities for every category and year (1990/1995–2025), and the county TOTALs add up to
  the national one. Checked by hand against direct queries (2026-12-03): water km Alba Iulia 1990/2015/2024 = 125.7 /
  265.3 / 304, Cluj-Napoca 400.5 / 584 / 694.5, Ciugud 5.5 / 23.6 / 24.7; sewer Alba Iulia 79.8 / 205.7 / 215.2,
  Cluj-Napoca 280.3 / 463.9 / 589 (Ciugud: no row before 2014, so no value, not 0); hospitals Cluj-Napoca 1995/2015/2024
  = 10 / 30 / 28, pharmacies 23 / 159 / 122, family-doctor practices 2015/2024 = 165 / 160 (INS counts them from 2003);
  continuous-admission hospital beds Alba Iulia 1990/2015/2024 = 1,321 / 758 / 764, Cluj-Napoca 6,107 / 5,099 / 5,392.
  Breaks: from 2022 health centres with hospital beds count as hospitals, and day-only units with hospital beds as units
  with day admission only; crèches left the health survey in 2014; laboratories are private only until 2005.
  `70049 CERNELE` (Dolj) has SAN101B values in 1995 but is now a village of Craiova: left out, reported. The pivot gave
  no data from 00:27 to about 08:00 EET on 2026-12-03 (timeouts, or an empty HTTP 200 after 60 s), and once HTTP 500.
- **POP107D extended to 1992** (35 years, 1992–2026; 2015+ keeps its original query and cache key). 235 UATs were
  created after 1992 and have no values before (first years 1996–2011); for those county-years (530) INS's own county
  and national TOTAL rows are published; all complete sums equal INS's totals. Checked: Alba Iulia 1992 = 72,432,
  Cluj-Napoca 1992/2005/2026 = 311,674 / 313,904 / 324,860, Ciugud 2,652 / 2,654 / 3,448, Alba county 419,698 /
  397,650 / 360,199, Romania 23,143,860 / 22,648,514 / 21,646,220.
- **SCL103D extended to 1992** (2026-12-04, owner's "take all public data"; the matrix starts in 1992, its notes: "Datele
  sunt disponibile incepand cu anul 1992"; INS labels school year Y/Y+1 as Y: "anul 2019 (anul universitar 2019/2020)";
  "invatamantul preuniversitar" leaves out crèches and kindergartens). 34 years, 320,388 values; every county total equals
  the sum of its localities. `70049 CERNELE` has values 1992–1995 but is a village of Craiova today: left out, reported.
  Checked against direct pivot queries: Alba Iulia kindergarten / pre-university 1999 = 2,069 / 15,333, 2004 = 2,164 /
  12,994, 2013 = 2,431 / 11,021; Ciugud 1999 = 95 / 200, 2013 = 55 / 98.
- **LOC101B series breaks per value** (2026-12-04; from 1990 since wave 9, with public and private ownership): TEMPO has
  no status codes, so every value of 1991, 2001, 2011 and 2021 of `ro-dwelling-stock` and `ro-living-floor-area-uat`
  carries Locatrix's flag `census_rebased` ("break in series: INS recalculated the housing stock from a population and
  housing census", `seriesBreak: true`; `TempoLocalitySpec.SeriesBreaks`); the ratios carry it (`CarriedFlags`). INS
  names only the 2021 recalculation; the others are read from the data: national stock 8,006,349 → 7,659,003 (1990→1991),
  7,907,520 → 8,107,114 (2000→2001), 8,427,941 → 8,722,398 (2010→2011), 9,156,311 → 9,930,134 (2020→2021), against
  +20,000–70,000 a year otherwise: the year ends nearest the censuses of January 1992, March 2002, October 2011 and
  December 2021. The old 2015 start was only the spec's default `firstYear`. 235 UATs first appear 1995–2010 (created
  later; no 0 before their first row; their area is in the parent UAT until then).
- **AGR101B** land fund by use, per county and locality (verified 2026-12-04, built as `ro-uat-land-fund`, spec file): hectares,
  1990–2014 (`intrerupere.lastPeriod` = 2014), last updated 08-07-2015; INS's notes: the series stays at 2014 until ANCPI
  finishes the national cadastre; in 1992 country/county areas were remeasured (OCOTA + Military Topographic Directorate),
  but the national total is 23,839,071 ha in every year 1990–2014 (238,390.71 km²), so no break is flagged. 13 categories
  (Total, agricultural and its 5 uses, non-agricultural and its 5 uses; non-agricultural from 2010) × "Forme de
  proprietate" (Total; private from 2010, not published: the `tempo-locality` kind fixes extra dimensions at Total). Licence
  as TEMPO. 3,183 localities; `70049 CERNELE` has 1990–1995 values (village of Craiova today: left out, reported).
  Against `ro-uat-area` (2014): country +0.0013 %, counties median 0.08 % (max 0.86 %), UATs median |diff| 0.46 %,
  828 of 3,181 UATs > 2 %, 397 > 5 % (not the 2 % median noted for wave 7). Checked live (AGR101B pivot): Alba Iulia
  10,365 ha (1990–2014), Ciugud 4,391, Ceru-Băcăinți 4,398 (1990) / 4,900 (2000–2014), Cluj-Napoca 17,952 / 17,953 (2014),
  Alba 624,157; agricultural, arable, forest and built-up land equal too.
- **POP107D by age group and sex** (verified 2026-12-04, built as `ro-population-age-uat` + ratio `ro-population-age-structure`):
  104 age options (Total, 18 five-year groups 0–4 … 80–84 and 85+, single years 0–84) × Total/Masculin/Feminin, 1992–2026.
  The pivot leaves zeros out (Tulcea, 6 years: 17,442 cells asked, 16,388 rows; every gap was a zero or a UAT not yet
  created). Published: the 18 groups (both sexes) and men and women (20 indicators, 2,196,400 values, 77.5 MB in 35 yearly
  files); 506 cells written as 0 (place's groups add up to its own total). Every geo-year's groups and men + women equal
  `ro-population-uat` (109,820 of 109,820). Not published: single years; the 36 groups by sex (about 150 MB more; owner
  decision). Checked live for Alba Iulia, Ciugud, Ceru-Băcăinți, Cluj-Napoca, Alba and Romania in 1992/2005/2021/2026
  (600 values, all equal); e.g. Romania 2026: 0–14 = 2,983,558, 15–64 = 14,586,073, 65+ = 4,076,589, men 10,554,731,
  women 11,091,489 (old-age dependency 27.95, women per 100 men 105.09).
- **Wave 9 UAT matrices (verified 2026-12-04, built; licence as TEMPO, commercial use allowed, attribution "INS,
  TEMPO-Online")**, every year and column TEMPO has, one `tempo-locality` spec each, plus a per-capita `ratio` spec:
  | Matrix | Title (INS) | Years | Localities | Unit | Dataset |
  |---|---|---|---|---|---|
  | `GOS108A` | Cantitatea de apa potabila distribuita consumatorilor (Total; din care: uz casnic) | 2000–2025 | 2,763 | thousand m³ | `ro-drinking-water-supplied-uat` |
  | `GOS107A` | Capacitatea instalatiilor de producere a apei potabile | 2000–2025 | 2,550 | m³/day | same |
  | `GOS116A` | Lungimea totala a conductelor de distributie a gazelor | 1990–2025 | 1,072 | km | `ro-natural-gas-uat` |
  | `GOS118A` | Gaze naturale distribuite, dupa destinatie (Total; uz casnic) | 2000–2025 | 1,088 | thousand m³ | same |
  | `GOS109A` | Energia termica distribuita | 1993–2025 | 382 | Gcal | `ro-heat-distributed-uat` |
  | `GOS104A` / `GOS105A` | Lungimea strazilor orasenesti (total / modernizate) | 1990–2025 | 320 towns | km | `ro-urban-streets-uat` |
  | `GOS103A` / `GOS102A` | Suprafata spatiilor verzi / Suprafata intravilana | 1993–2025 | 320 towns | ha | `ro-urban-green-space-uat` |
  | `POP307A` / `POP308A` | Stabiliri / Plecari cu domiciliul (incl. migratia internationala) | 1990–2025 | 3,183 | persons | `ro-domicile-migration-uat` |
  | `POP309E` / `POP310E` | Emigranti / Imigranti definitivi | 1994–2025 | 3,182 / 3,181 | persons | same |
  | `POP304B` / `POP305B` | Stabiliri / Plecari de resedinta | 1990–2025 | 3,183 | persons | `ro-residence-migration-uat` |
  | `POP210D` / `POP212B` | Casatorii / Divorturi | 1990–2025 | 3,183 / 3,182 | number | `ro-marriages-divorces-uat` |
  | `POP208C` | Decedati sub 1 an | 1990–2025 | 3,157 | persons | `ro-infant-deaths-uat` |
  | `FOM104D` | Numarul mediu al salariatilor | 1991–2024 (1990 county only) | 3,182 | persons | `ro-employees-uat` |
  | `LOC103B` | Suprafata locuibila existenta (Total, publica, privata) | 1990–2025 | 3,182 | m² | `ro-living-floor-area-uat` |

  All updated 2026 (02-06 to 11-11). Findings: GOS102A–GOS105A name the locality dimension "Municipii si orase" (towns
  only); `61069 BANEASA` (Constanța) is listed there with rows until 2018 but is a commune in SIRUTA, so it gets no value
  (not 0) after 2018. GOS109A lists a 1993-only county "Mun. Bucuresti -incl. SAI" with no localities and not in the
  national total (reported, not published). GOS107A capacity follows where the plants stand (Cluj-Napoca 0 from 2014,
  Alba Iulia from 2004), so no per-inhabitant capacity is published. GOS108A falls from 995 to 744 million m³ between
  2014 and 2015 with no reason given. POP307A/308A include international migration: arrivals − departures equals
  immigrants − emigrants nationally (2022: 6,401 both). TEMPO has no per-locality migration balance (POP303B: county
  only), so none is published. POP304B/305B: residence counted on 1 January from 2001 (1 July before), flagged
  `reference_date_changed`. LOC101B/LOC103B 2019–2020 public/private rows of Botoșani, Ilfov, Maramureș, Vaslui, Brăila,
  Satu Mare do not add up (negative locality values, e.g. Iana −1 in 2019): reported, those zeros not written. LOC103B
  1990–1994 national totals differ slightly from the county sums (INS's thousand m² conversion; reported).
  `70049 CERNELE` and `167589 GORANU` have pre-1996 rows but are not UATs today (reported, as before). Not built:
  `GOS111A` (wastewater plants, stopped 2004), `GOS112B` (public transport vehicles: Bucharest includes Ilfov in
  1990–1996 and 2000–2016), `LOC108B` (permits: two units in one dimension), `SOM101E` (monthly).

### 2.1 Census 2021 (RPL2021) final results (verified 2026-12-02, built)
- Page: https://www.recensamantromania.ro/rezultate-rpl-2021/rezultate-definitive/ — about 180 linked tables, XLS/XLSX,
  published May 2023 to March 2026 (folder in each link; e.g. 7.12 revised Feb 2026). Reference moment 1 December 2021.
- **Not in TEMPO** (no census matrix among the 1,939 matrices of `matrix/matrices`, checked 2026-12-02) and **not on
  data.gov.ro** (CKAN search "recensamant", "census", "RPL2021": nothing from INS).
- UAT-level tables: 1.03.2 residents by 5-year age band (`Tabel-1.03_1.3.1-si-1.03.2.xls`, 769,536 bytes, BIFF8 with
  sheets 1.03.1 national/regional/county and 1.03.2 county + UAT); 1.05 by domicile; 1.06 by birthplace; 1.22 residents
  by sex with **SIRUTA codes** for UATs and villages (`Tabel-1.22.xlsx`, 810,548 bytes); 2.02–2.04 ethnicity, mother
  tongue, religion; 5.29/5.30 active population and employment by locality; 7.12 buildings, dwellings, rooms
  (`RPL2021_Tabel-7.12.xlsx`, 253,259 bytes; Bucharest also by sector). Households (6.x) and education (3.x) only to county.
- Table 1.03.2 layout: one block per county (county row, then municipalities, towns, communes; blank row between);
  Bucharest is one row. Names only (no SIRUTA), with older spellings: ÂNTREGALDE (Întregalde), RÂMETEA (Rimetea),
  ABRAMUȚ (renamed Petreu, Senate bill L684/2022). Small values hidden as `*` ("valoare confidentiala"), `-` = none.
  The county rows equal the sums of their UATs and the bands add up to every total (checked for all rows).
- **Licence**: the site states no licence or terms (checked home page and footer: only personal-data and cookie
  notices). The tables carry "Sursa: INS, Recensământul populației și locuințelor din anul 2021, date definitive".
  INS's reuse page (https://insse.ro/cms/en/content/re-use-ess-statistics) covers all information INS produces, so
  the same terms as TEMPO apply (precise source, no distortion; Law 179/2022 art. 2: commercial or non-commercial).
  The owner extended the TEMPO commercial-use decision to the census on 2026-12-02: commercial use **allowed**
  (`SourceRegistry.InsCensus`). INS's written reply (06) should cover the census too. Attribution: "Source: INS
  (www.insse.ro), Population and Housing Census 2021 (RPL2021), final results".
- Built: `ro-census-2021-uat` (resident population, 0–14, 15–64, 65+ from table 1.03) and the ratio
  `ro-census-age-shares` (shares aged 65+ and 0–14). The .xls is read with ExcelDataReader (NuGet, MIT, no dependencies).
- Table 5.29 (verified 2026-12-04, built as `ro-census-2021-activity` + ratio `ro-census-2021-activity-rates`;
  `Tabel_5.29.xlsx`, uploaded 2024-08, 388,394 bytes): "Populația rezidentă activă și inactivă pe județe, medii de rezidență
  și localități"; label columns A county, B Urban/Rural, C locality; 12 columns (resident; active = employed + unemployed;
  inactive = pupils/students, pensioners, homemakers, supported by persons / by the state or private organisations / from
  other sources, other). `*` confidential (332 values), no SIRUTA. Every row, urban/rural row and county adds up; all
  3,181 UATs matched (Rimetea, Petreu, Rișca via `Renamed`). Licence as table 1.03.
- Table 1.06 (verified 2026-12-04, built as `ro-census-2021-birthplace` + ratio `ro-census-2021-birthplace-shares`;
  `1.06_1.06.1-si-1.06.2.xls`, uploaded 2023-06, 516,096 bytes): sheet 1.6.2 per UAT (both sexes only; 1.6.1 has sexes by
  county): resident; born in the place; elsewhere in the county (urban, rural); another county (urban, rural); abroad (EU,
  outside the EU). No empty row between counties: a county row is a county name followed by a city or town (the commune
  Călărași in Botoșani is not one). **Source defect**: 65 names lack the letter I after Ț in the file's bytes
  ("CERU-BACAINȚ", "GALAȚI BISTRIȚEI", "MUNICIPIUL GALAȚ"); matched with the I restored only when exactly one UAT of the
  county fits, reported. Bucharest's in-county columns are `-`. All rows add up; 173 confidential values.
- Checked independently (own .xlsx parser / sheet dump, 2026-12-04): Alba Iulia, Ciugud, Cluj-Napoca, Alba, Cluj and
  Romania, all 12 + 11 columns equal the published values (e.g. Romania active 8,185,019, unemployed 495,848, born abroad
  386,491; Cluj-Napoca born in the place 140,188 of 286,598).
- Table 7.12 (verified 2026-12-02, built as `ro-census-2021-dwellings` + ratio `ro-census-housing-ratios`): one sheet,
  10 columns (buildings, of which with conventional dwellings; conventional dwellings, of which occupied; rooms = living
  + professional-only rooms; area (m²) = living + professional-only). Layout: ROMÂNIA, then each county row followed by
  an empty row and its UATs (the next county starts without an empty row); Bucharest's city row is followed by its six
  sector rows. `-` = 0, no `*` cells. Names as in 1.03 except `RÂȘCA` (Cluj, SIRUTA spells it Rișca, 59238; Suceava has
  its own Râșca). All 3,181 UATs matched; every county row equals the sum of its UATs, ROMÂNIA the sum of the counties,
  the sectors the Bucharest row, in all 10 columns. The 43 county/national rows equal table 7.1
  (`RPL2021_Tabel-7.1.xlsx`, by region and county) in all 10 columns. No dwellings table is keyed by SIRUTA.

### 2.2 Census 2021 population grid, 1 km (Eurostat GISCO; verified 2026-12-03, built)
- INS's 13 census variables per 1 km² cell (EPSG:3035), Reg. (EU) 2018/1799. Licence CC BY 4.0, © European Union;
  INS's INSPIRE metadata: "No conditions apply to access and use" (05 §4.4).
- European release `census/2021/Eurostat_Census-GRID_2021_V3.zip` (566 MB, 2026-06-19): its combined CSV adds both
  countries in 1,287 border cells (BG-RO 750, HU-RO 537). Per-country files: `census/2021/INSPIRE/Data/RO_PD_3035_CSV.zip`
  (13 MB, 2024-07-18; SDMX-style CSV, one row per cell and variable, 240,178 cells), Romania's own figures: T sums to
  19,053,815, the census total. Population values identical to V3's Romania file (2026-12-03); V3 corrected the land
  surface of 127 edge cells. No confidential (-8888) or missing (-9999) values for Romania; 71,167 inhabited cells.
- Built: `ro-population-grid-uat` and the map layer `ro-population-grid` (ADR-0022).

## 3. data.gov.ro (national open data portal)

- CKAN; Action API verified: `https://data.gov.ro/api/3/action/package_search`, `package_show`,
  `license_list`. **5,275 datasets** at research time.
- CORS `*` on API and resource downloads (verified).
- Licences in use (verified via `license_list`): `CC-BY-4.0` dominant for recent datasets;
  `uk-ogl` id is displayed as **OGL-ROU-1.0** (Open Government Licence Romania, https://data.gov.ro/pages/licence),
  which permits commercial reuse with attribution (full text read 2026-12-02: review in
  [06-ins-reuse-request.md](06-ins-reuse-request.md); ANOFM's January 2019 – May 2020 packages are under it);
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
  "Șomajul înregistrat – {lună} {an}" packages from 2019 to 2026 (latest seen: iunie 2026).
- **Licence per package** (CKAN `license_id`, re-checked 2026-12-02 with `package_search?fq=organization:…&rows=1000`):
  CC BY 4.0 from June 2020; OGL-ROU-1.0 (`uk-ogl`) for 17 packages: `somajul-inregistrat` (August–December 2018; only
  its August file is used) and every month from January 2019 to May 2020 (no August 2019 package). Commercial use is
  allowed under both. The builder reads each package's licence and publishes the dataset with two sources: `anofm`
  (CC BY 4.0) and `anofm-ogl` (OGL-ROU-1.0, attribution with the licence's C1 sentence "Conține informații publice în
  baza Licenței pentru Guvernare Deschisă v1.0", since the packages give no attribution text); a package under any
  other licence is skipped and reported (`source.licence_unsupported`).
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
- Health: `acreditarea-unitatilor-sanitare-2025` (CSV/JSON/XLSX; built, §3.10), `unitati-cu-paturi` (INSP; §3.12, not built).
- Tourism: INS monthly accommodation statistics (CSV, 2019–2021 packages found).
- Hydrography: Apele Române SHP (2026).
- Census 2021 (RPL2021): **not found** by search on data.gov.ro (re-checked 2026-12-02); it is published on
  https://www.recensamantromania.ro/ only (§2.1).

### 3.5 MDLPA — local budget execution per UAT and county council, 1999–2014 and 2024 (verified 2026-12-03, built)
- Package `politici-fiscale-si-bugetare-locale` (organisation `mdrap`, Ministry of Development, Public Works and
  Administration), `license_id` **CC-BY-4.0** (re-checked by `package_show` 2026-12-03; the builder checks it on every
  build). Resources: population on 1 January 2021–2024 (INS figures, not used) and **"Situația veniturilor și
  cheltuielilor - 2024.xlsx"** (3,092,885 bytes, uploaded 2026-04-03). The same file (identical SHA-256) is also the only
  resource of package `situatia-veniturilor-si-cheltuielilor-2024` (2025-12-16). **Only 2024 is published under CC BY**;
  2025 not yet. Older years: package `situatia-venituri-si-cheltuieli-uat-uri-1999-2014` (organisation `mdrap`,
  `license_id` `uk-ogl` = **OGL-ROU-1.0**, accepted by the owner 2026-12-03; source entry `mdlpa-local-budgets-ogl`
  with the OGL attribution sentence; licence checked per package on every build), 16 resources "Venituri si cheltuieli -
  anul YYYY" (.xls, metadata_modified 2017-07-07), all read. **2015–2023: searched again 2026-12-03 (data.gov.ro
  `package_search` for "executia bugetelor locale", "bugete locale", "situatia veniturilor", "venituri proprii",
  "buget local", "executie bugetara" …, and every `mdrap` / `mfp` package): not found.**
- Content: Annex 24, "Situația privind execuția veniturilor și cheltuielilor bugetelor locale pe unități
  administrativ-teritoriale", amounts executed in lei, "Perioada: 31.12.2024". Sheets `total TARA`, `total COMUNE`,
  `total ORASE`, `total MUNICIPII`, `total CJ` (one row per county, numbered 1–42) and `1`…`42`, one per county; the
  sheet number is the county's row in `total TARA` (alphabetical by the Ministry's spelling, Bucharest = 42), checked
  against each sheet's title ("Judeţul: ALBA", "MUNICIPIUL BUCURESTI").
- County sheet: rows TOTAL JUDEŢ (A+B+C+D), A. Consiliul judeţean, B. municipii, C. oraşe, D. comune; each UAT row has
  `Nr. crt.`, **Cod SIRUTA**, name and 50 numbered columns: 1 VENITURI TOTALE, 2 VENITURI PROPRII (49.90; "din care"
  3–7 income-tax shares and allocations), 8–13 amounts shared from VAT, 14 voluntary transfers, 15 asset sales (39.02),
  16–17 subsidies, 18–20 EU/donor amounts, 21 other; 22 CHELTUIELI TOTALE, 23–37 economic titles (10 personnel, 20 goods
  and services, … 56/58 EU-funded projects, 60/61 PNRR grant/loan, 70 capital, 79 financial operations, 85 recoveries,
  negative), 38–50 functional chapters.
- Arithmetic (every row and subtotal, all 3,187 UAT rows): revenue = col 2 + cols 8–14 + 16–21 (so col 15 is within own
  revenue; the heading's "(col.2+5+...+14)" does not fit); expenditure = Σ titles = Σ chapters. Sections B/C/D = their
  rows; TOTAL = A+B+C+D; each summary-sheet row = the matching section of its county sheet; `total TARA` TOTAL = Σ.
- **Defects found** (reported in the build report, values unaffected): county sheets 2–42 label columns 1/2 with codes
  49.90/48.02 (sheet 1 and the summary sheets: 00.01.02/49.90, which fit the headings); Botoșani lists 15 communes again
  in section C with no amount; Suceava has 6 SIRUTA codes with no name and no amount; Bacău has 3 unnamed lines in
  section B with a negative column 1 only (not in the subtotal); headings of cols 33/34 vary (Caraș-Severin: both "fonduri
  PNRR"; Galați: col 33 worded as the loan component); names use old spellings and prefixes ("CONSILIUL LOCAL",
  "PRIMARIA", "U. A. T."). SIRUTA codes matched all 3,181 UATs (Bucharest = general budget + 6 sectors, summed).
- Own revenue: Law 273/2006 art. 5(1)(a) — "venituri proprii, formate din: impozite, taxe, contribuții, alte
  vărsăminte, alte venituri și cote defalcate din impozitul pe venit".
- **1999–2014 workbooks** (read 2026-12-03): 11 table layouts (1999; 2000; 2001–2002; 2003; 2004; 2005; 2006;
  2007–2008; 2009–2010; 2011–2014; 2024), 15–50 columns. Old budget classification to 2005 (titles: personnel,
  materials and services, subsidies/transfers, capital, other; ~9 chapters), Ordinul MFP 1954/2005 from 2006. Units:
  1999–2004 "milioane lei" (old lei) → ×100 lei (Law 348/2004: 10,000 ROL = 1 RON); 2005 onwards lei. 1999–2008 rows
  have no SIRUTA code (matched by name within the county). Columns whose meaning has no clear 2024 equivalent get their
  own line id and years (e.g. "Venituri proprii" 1999–2003 leaves out the tax shares that 2004+ include; "Alte
  venituri" differs by year); none is mapped by guess. 1999 has a population column (read, not published).
- **Defects found in 1999–2014** (all in the build report): amounts formatted as Excel dates (read back as numbers,
  identities hold), "," cells, text in amount cells ("EROARE ART/CAP", Caraș-Severin 2009–2010), period lines naming
  another period (Iași, Sălaj, Suceava 2002; Hunedoara 2005 "TRIM 1 2006"; Mureș, Prahova 2006; Giurgiu, Mehedinți
  2008), a title naming two counties (Mehedinți 2008), section rows labelled in many ways ("289, A. Consiliul judeţean",
  "cod siruta 298 Consiliul judeţean", "TOTAL BUGET PROPRIU", "TOTAL PREFECTURA", an unlabelled row A in Caraș-Severin
  2009–2012), SIRUTA codes shifted or copied (Ilfov 2012–2013, Covasna 2009–2013; the name is used), identity
  breaks (e.g. 1999 Iași county council expenditure ≠ Σ titles), summary rows differing from county sheets
  (Maramureș, Olt CJ 2008; Vrancea, Bucharest 2009; Buzău 2010). Names: legacy-font letters (º ª Þ Ã) in Arad 2001,
  "C.L." / "COMUNA" / list-number prefixes, î-for-â spellings, abbreviations (TG, RM, DR.TR.); rows of UATs that no
  longer exist or cannot be named uniquely are reported with their revenue and stay only in county totals.
- "total CJ": 2000–2007 and 2009 it includes Bucharest's general budget (sheet 42 row A; the difference equals it
  exactly, and the 2003 sheet is titled "TOTAL CONSILII JUDEŢENE ŞI CONSILIUL GENERAL AL MUNICIPIULUI BUCUREŞTI");
  2008 it differs from the sheets (Maramureș, Olt); it equals Σ county councils in 1999, 2010–2014 and 2024. The
  national county-council value is therefore **Σ of the 41 county councils, computed by Locatrix** (catalog
  `derivedLevels: ["country"]`), per line only where all 41 have a value (2008 Vrancea and 2014 Harghita each lack one
  line: no national value there, `value.national_incomplete`); ADR-0021.
- Renamed UATs (`LocalBudgetRenames`, each row cited to its law on legislatie.just.ro, checked 2026-12-03): Law 35/1996
  (MO 102/1996; Pescari → Coronini, Bosia → Ungheni, Ieșelnița → Eșelnița, Siliștea Nouă → Siliștea-Gumești, Purani →
  Vitănești), Law 614/2001 (Unirea, Hunedoara → General Berthelot), Law 544/2002 (Viișoara, Neamț → Alexandru cel
  Bun), Law 209/2003 (Horodnic → Horodnic de Jos, Horodnic de Sus split off), Law 370/2007 (Basarabi → Murfatlar), Law
  150/2011 (Brazii, Ialomița → Rădulești), Law 214/2012 (Ciuhoi → Sâniob): 88 rows of 1999–2013 now matched (info
  `geo.renamed`). The Ministry kept old names for years after the law (Coronini until 2006). Searched with no act
  found (left unmatched): Izverna, Fierbinți, Teliuc, Lăpugiu, Vânători, Dărăști; most other unmatched names are
  misspellings or short forms of today's names.
- Datasets (`LocalBudgetBuilder`, 10 specs): `ro-local-budget-uat` (8 headline indicators, 1999–2014 + 2024; county
  /national = Σ UATs, i.e. B+C+D) with `-revenue`, `-expenditure-title`, `-expenditure-chapter` (every line, 2006–2014
  + 2024) and `-1999-2005` (every line of the old tables); the same five for county councils (`ro-local-budget-county-
  council…`, row A). Own revenue without the income-tax shares = own revenue − Σ 04.02.xx lines (2006+), − 31.02.01 − 31.02.03 −
  32.02 (2004–2005: the "din care" lines within own revenue; in 2004 = current + capital revenue, 00.02 + 30.00), computed
  by Locatrix; none for 1999–2003 (own revenue there excludes the shares). Ratios `ro-local-budget-per-capita` (per inhabitant by domicile, POP107D, 1992+ so every budget year; own-revenue
  share) and `ro-local-budget-county-council-per-capita` (per resident, Eurostat 2014+, and per domicile; no national
  value). No direction (ADR-0015).

- **Wave 7 ratios** (2026-12-04, `Derived/DerivedDatasets.cs`, no direction: no cited reference): `ro-local-budget-education-per-pupil`
  (chapter 65.02 "Învățământ" 2006–2014 + 2024, and 57.02 of the old classification 2000–2005, ÷ kindergarten children +
  pre-university pupils of school year Y−1/Y, SCL103D); `ro-local-budget-health-per-capita` (chapter 66.02 ÷ POP107D);
  `ro-local-budget-transfers-per-capita` (Σ chapter 11.02 VAT lines; subsidies 42.02 + 43.02 where listed; both; ÷ POP107D);
  `ro-local-budget-spending-shares` (capital, EU titles 56 + 58, PNRR titles 60 + 61 ÷ total expenditure); and the
  county-council versions in `ro-local-budget-county-council-ratios` (shares with a national value = Σ 41 councils;
  health and transfers per resident and per domicile, no national value). A sum of lines uses the lines the year's table
  lists; a place lacking one of them gets no value (`derived.missing-part`: 2008 Vrancea, 2014 Harghita council lines).
  What local budgets pay for education was **not verified** (e.g. teachers' salaries): national spending per pupil is
  62 lei in 2000, 1,596 lei in 2005, 4,037 lei in 2014 and 4,053 lei in 2024 (nominal), so the scope changed over time;
  the descriptions say "local-budget spending only" and "compare years with care".

### 3.6 DRPCIV — registered vehicle fleet (verified 2026-12-03, built)
- Package `parc-auto-romania`, organisation `directia-permise-inmatriculari` (Direcția Regim Permise de Conducere și
  Înmatriculare a Vehiculelor), licence `uk-ogl` = **OGL-ROU-1.0** (package_show 2026-12-03, metadata modified
  2026-01-15). Commercial use allowed; no attribution text in the package, so the C1 sentence "Conține informații publice
  în baza Licenței pentru Guvernare Deschisă v1.0" is used (source `drpciv-vehicles`, as for `anofm-ogl`). The builder
  re-checks the licence on every build and fails the step if it changes. Package notes: fleet on 31 December, updated
  yearly by 31 March.
- 37 resources: a CSV pair per year 31.12.2015 – 31.12.2025 (fleet; fleet with fuel, column `VALUE_NAME`), XLS/XLSX
  workbooks 2012–2023, and 2012–2014 CSVs behind old `http://data.gov.ro/storage/f/…` links. The links answer HTTP 301
  to https; .NET's HttpClient follows it (checked: 200, same bytes). Those three resources are named
  `parc_auto_YYYY.csv` and dated only in their description ("Situatia cuprinde parcul auto la 31.12.YYYY"): the builder
  takes the date from the description, requires the same year in the name (else warning, file skipped) and reports
  info `source.period_from_description`. Their layout is
  `RAR_CATEGORY;…;VALUE_NAME;COUNT(*)` with the county in `VALUE_NAME` and no fuel, so 2012–2014 have vehicles and cars
  but no electric or hybrid counts.
- Columns `JUDET;CATEGORIE_NATIONALA;CATEGORIE_COMUNITARA;MARCA;DESCRIERE_COMERCIALA;[VALUE_NAME;]TOTAL_VEHICULE`, one
  row per county, category, make and model (428,810 rows in 2025). Variants seen: 2015–2017 ',' fully quoted, UTF-8
  BOM; 2018–2023 ';' quoted; 2024 ',' and 2025 ';' unquoted with a leading blank-named row-number column and Latin-1
  bytes in some model names ("A5 COUPÉ"); quoted model names contain the delimiter ("TUCSON;IX35"). Only county totals
  are published; make and model rows are only added up.
- 42 county names every year, no diacritics, pre-1993 spellings `DIMBOVITA`, `VILCEA` (aliases); no "unknown" county
  row in any year, so the national value is the sum of the counties.
- Passenger cars = national category `AUTOTURISM` (8,771,216 in 2025; EU category M1 alone: 8,402,251). The fuel
  file leaves out trailers (no fuel); its car count equals the fleet file's except Cluj 2015 and Cluj and Vrancea 2016
  (1 car each), reported. Car fuels: `BENZINA`, `MOTORINA`, `ELECTRIC`, `HIBRID 01`–`HIBRID 06`, `BENZINA+GPL`, …;
  the package does not explain the `HIBRID` codes, so they are published together as hybrid.
- Checked by an independent script (Python `csv`) against the published values, 2025: national 11,222,292 vehicles,
  8,771,216 cars, 61,453 electric, 379,677 hybrid; Alba 209,570 / 156,236 / 690 / 2,745; Dâmbovița 248,896 /
  198,462 / 577 / 3,706; Bucharest 1,691,056 / 1,347,535 / 22,652 / 170,219 (2016 checked the same way).
- 2012–2014 checked the same way (independent Python `csv` script): 2012 national 5,710,773 vehicles, 4,485,148 cars.
- Excel workbooks 2012–2023 (one sheet per county plus a national sheet; sheet title in the last text cell of row 0;
  the 2022 workbook titles some sheets with the SIRUTA county number "40" or a code "BH"): the summary rows at the top
  give passenger cars by age band (0–2 … over 20 years in every year; 0–4 … over 12 years from 2013) and by fuel
  (diesel, petrol). Only the top 80 rows of each sheet are read. Cars are `AUTOTURISM` up to 2019 and EU M1/M1G from
  2020, so the count equals the CSV's in every county 2012–2019 and is slightly higher from 2020 (RO 2020: 7,274,728
  against 7,273,033).
- Datasets `ro-registered-vehicles` (2012–2025), `ro-registered-vehicles-ratios` (cars per 1,000 residents, Eurostat
  resident population on 1 January of the same year; cars per 1,000 inhabitants by domicile, INS population by
  domicile on 1 January of the next year = 31 December; electric and hybrid shares), `ro-passenger-cars-by-age`
  (2012–2023) and `ro-passenger-cars-age-shares` (shares of cars over 20 / over 12 years old and diesel; no direction).
- Direction (owner decision 2026-12-03, ADR-0015): `electric_car_share` is higher-is-better against Regulation (EU)
  2023/851 (CO2 standards for new cars, 100 % reduction from 2035), cited as https://eur-lex.europa.eu/eli/reg/2023/851/oj
  and the Commission page on CO2 standards for cars and vans; legislation.gov.uk `/eur/2023/851` returned 404 on
  2026-12-03 (it holds EU law only up to 2020). The hybrid share and cars per 1,000 people have no direction.

### 3.7 Ministry of Health — hospitals and beds (verified 2026-12-03, built)
- Package `spitale-unitati-paturi`, organisation `ms`, **CC BY 4.0**. One resource, "SPITALE (UNITĂŢI- PATURI) la
  31.XII.2024.xls" (48 KB, modified 2025-09-30), one sheet: header "JUDEŢUL" / "UNITĂŢI", "PATURI" / "TOTAL", a
  "Total Ţară" row and 42 county rows with abbreviated names ("Bistriţa-N.", "Caraş-S.", "Satu-Mare", "M.Bucureşti").
- Columns: units (total, urban, rural), beds (total, per 1,000 inhabitants, urban, rural), and units and beds by
  owner: Ministry of Health, local administration, Romanian Academy. The owner columns add up to the totals (329 =
  53 + 275 + 1 units, 116,828 = 26,484 + 89,431 + 913 beds): **private hospitals and those of other ministries are
  not in the table**. Quirk (not published): Ilfov has 0 Ministry of Health units but 334 Ministry of Health beds.
- Hidden helper columns hold "OK!" and the population of 01/01/2024: 19,067,576 = Eurostat's resident population on
  1 January 2024 (Alba 325,697). Locatrix's `hospital_beds_per_1000` uses the same pairing and reproduces all 42
  county values of the table's "la %o loc." column exactly (national 6.1271; the table rounds to 6.13).
- Not the same as INS's TEMPO SAN101B/SAN102C (health units and beds per locality, built separately per UAT), which
  count units by ownership, private ones included.
- `indicatori-sintetici-unitati-paturi-personal` (ms, CC BY 4.0) was also read: a national series 1950–2024 (units,
  beds, staff), no county → not used.
- Older years, all organisation `ms`, **OGL-ROU-1.0** (source `ms-hospitals-ogl`, C1 attribution sentence):
  `unitati-sanitare-si-paturi-in-unitati-sanitare` / `nitati-sanitare-si-paturi-in-unitati-sanitare` (the same table
  for 31.XII.2014; "UNITĂŢI"/"PATURI" in the "JUDEŢUL" row, not the row below) and `lista-unitatilor-cu-paturi-publice`
  ("Lista unităților cu paturi" on 31 December 2015 and 2018, sheet "Spitale": one row per hospital and a county
  subtotal row with blank first cell, the county name and the unit and bed counts; Teleorman misspelled "TELEROMAN").
  Results: 329 / 330 / 331 / 329 hospitals and 117,053 / 116,885 / 116,549 / 116,828 beds in 2014 / 2015 / 2018 /
  2024; the national row equals the sum of counties every year. 2014 beds per 1,000 inhabitants by domicile (INS,
  1 January 2015) = 5.25, the table's own "la %o" value.
- 2016 (beds only): package `unitati-sanitare-si-paturi-in-unitati-sanitare-31-decembrie-2016` (OGL-ROU-1.0, 42
  resources, one .xls per county, "Situatia unităţilor sanitare şi paturi … - 31 decembrie 2016 - Timis"). Dated 2016
  from the package title and every resource name (the notes say "31 decembrie 2015", apparently copied; values differ
  from the 2015 list, e.g. Bucharest 16,989 against 16,966). The sheet title spells the county with spaced letters
  ("judeţul T I M I Ş") and is checked against the name. Read: the last "TOTAL JUDEŢ" row; where there are two, the
  first ("din care") also counts railway and defence hospitals (Timiș 5,266 = 4,885 + 212 CF + 169 military), which the
  other years leave out. Hospitals are listed without saying which ones the total covers → no 2016 hospital count;
  national = sum of counties = 116,823 (independent script: same). 2016 by domicile, Timiș: 4,885 / 746,986 = 6.54.
- No county file for 2017 or 2019–2023 was found. Not built (other tables, one year each): the 2014 package's other
  county tables (sanatoria, children's beds, TB beds, clinical beds by specialty, dispensaries, pharmacies, practices,
  42 per-county unit lists) and the 2024 packages `paturi-in-spitale` (beds by specialty), `paturi-de-spital-pentru-copii`,
  `paturi-clinice-in-spitale` (CC BY 4.0); a 2015 Alba specialty file (one county).
- `resurse-unitatipaturi` (OGL-ROU-1.0): the yearbook sheet "tab103-110", tables 103–110 by county for 1970, 1980,
  1989, 1990 and 1995–2014 (public hospitals, polyclinics, territorial and enterprise dispensaries, crèches,
  pharmacies, public hospital beds, beds per 1,000 inhabitants as published). Source: INS and CNSISP-INSP. The
  TOTAL row is checked against the counties and a few years do not add up in the source (warnings, e.g. beds 1998:
  164,526 against 164,497).
- Conventional signs (checked 2026-12-03): the sheet and the package's two other resources ("UNITATI - PATURI",
  "NUMAR PATURI ÎN SPITALE PE UNELE SPECIALITĂŢI", read the same day) carry no legend, and no Ministry of Health or
  CNSISP yearbook with one was found online. The tables give INS as their source, so INS's Romanian Statistical
  Yearbook legend applies, "SIMBOLURI FOLOSITE / SYMBOLS USED": "- = nu este cazul / data not applicable", "... =
  lipsă date / data not available" (also "~" non-totalised, "c" confidential, "*)" less than 0.5), identical in the
  2018 edition (https://insse.ro/cms/sites/default/files/field/publicatii/asr_2018_engleza.pdf, PDF page 15) and the 2015
  time series (https://insse.ro/cms/sites/default/files/field/publicatii/asr_2015_serii_de_timp_en.pdf, PDF page 17).
  Neither sign is a number, so neither becomes a value, never 0; the build report lists them per sign. The sheet has
  "..." / "…" 97 times (Ilfov before 1997, Călărași and Giurgiu in 1970, crèches 2014, Mureș crèches 2002) and "-"
  three times (crèches 1970: Ialomița, Sălaj, Tulcea; the 1970 TOTAL, 430, equals the other counties' sum). The
  reader already did this, so no published value changed. (The INS servers answer 403 to clients without a
  browser-like User-Agent.) Spot checks: Bucharest beds 22,457 (1970)
  and 19,862 (2014), national beds 2014 125,369. Other resources of the package are national → not read.
- Datasets `ro-ms-hospital-beds-county` (2014, 2015, 2016 beds only, 2018, 2024), `ro-ms-hospital-beds-per-1000` (per 1,000 residents, Eurostat, same year;
  per 1,000 inhabitants by domicile, INS, 1 January of the next year) and `ro-health-units-history`.

### 3.8 CNAS — outpatient specialist doctors per health insurance house (verified 2026-12-03, built)
- Package `date-statistice-cnas`, organisation `casa-nationala-de-asigurari-de-sanatate`, **CC BY 4.0**, 113
  resources: per quarter, doctors per CAS, doctors per specialty, and doctors' incomes. 20 per-CAS tables (names
  "Nr medici … pe judete", "… pe case de asigurari de sanatate …", "Nr. medici ambulatoriu pe CAS la DD.MM.YYYY"):
  2021 Q1, Q2, Q4; 2022 Q1 – 2024 Q2; 2024 Q4 – 2026 Q2 (no table for 2021 Q3 and 2024 Q3, reported).
- One sheet: "Specialisti | Primari | TOTAL" (grade specialist, grade primar), 43 numbered rows, a TOTAL row, footnotes
  ("doctors under contract with the CAS are counted as natural persons"). Doctors of clinical specialties in outpatient
  specialty care only (not family doctors, not hospital-only doctors).
- Rows: 41 counties, "BUCURESTI", "BISTRITA" and "CARAS" (aliases) and **AOPSNAJ**, the national house of the
  defence, public order, national security and judiciary staff: not a county, reported (`geo.not_a_county`) and left
  in the national total only (1,607 of 27,010 doctors on 30.06.2026). TOTAL = sum of the 43 rows (checked 2026-Q2,
  2025-Q4, 2021-Q1).
- Checked by an independent script (the xlsx XML read with Python's standard library): 30.06.2026 Alba 224 / 197 /
  421, Caraș-Severin 91 / 116 / 207, Bucharest 2,744 / 2,062 / 4,806, national 27,010; doctors per 10,000 residents
  2025-Q4: Alba 11.19, Bucharest 26.05.
- Datasets `ro-cnas-outpatient-doctors` (quarterly) and `ro-cnas-outpatient-doctors-per-10k` (per 10,000 residents:
  Eurostat resident population on 1 January of the quarter's year, so the 2026 quarters wait for Eurostat's 2026
  population, reported; per 10,000 inhabitants by domicile: INS population by domicile on 1 January of the quarter's
  year, 2026 included: RO 2026-Q1 12.03, Bihor 14.66; no direction).
- Family doctors (26 tables "Veniturile medicilor de familie …" / "Venituri medici (de) medicina primara (pe judete) …",
  2021-Q1 – 2026-Q2): per county, the number of doctors and their minimum, mean and maximum gross quarterly income in
  classes of list size. Only doctors paid for the whole quarter are classified (CNAS footnote). Dataset
  `ro-cnas-family-doctors`: doctors (sum of the classes) and mean income weighted by the doctors in each class. A class
  with doctors whose mean income is 0 or outside its minimum–maximum range (49 such classes in 26 tables, e.g. Olt
  2021-Q2: min 991,183.54, mean 99,183.54) keeps the count but drops that county's mean income (warning), and then the
  national mean too (same rule as the outpatient incomes below).
  Four tables without counties (national only) are skipped. Checked: Alba 2026-Q2 171 doctors, mean 130,572.34 lei;
  national 9,251 = the TOTAL row.
- Outpatient clinical doctors' incomes (43 tables "Venituri medici amb clinic … program de 7 ore si peste / program
  redus …", 2021-Q1 – 2026-Q2; one without a download link): up to 2023-Q1 specialties as rows, national only (not
  read); from 2023-Q2 one row per CAS and, per specialty (45), doctors and minimum, mean and maximum gross income per
  quarter. Dataset `ro-cnas-outpatient-doctor-income`: doctors (sum over specialties) and the doctor-weighted mean
  income, per working programme (7 hours or more; reduced). Many cells are inconsistent (mean outside min–max, mean 0
  with doctors, "29*143.13", "237.344.6"): a county's mean is published only when all its specialties pass (tolerance
  max(1 leu, 0.5 %) for rounding), otherwise only the count (warning); 33–42 of the 42 counties get a mean per table,
  the country only once (2024-Q3, 7 h). The reduced-hours table of 2023-Q3 repeats 2023-Q2 in every row and is
  not published (warning). Checked by an independent script on 2026-Q2 (both tables) and 2025-Q1: counts identical,
  means identical except one 0.01 rounding difference (Teleorman 94,423.86 vs Python's 94,423.85); Bucharest 2026-Q2
  7 h: 2,134 doctors, 107,680.88 lei; national 9,487 = CNAS's total row.
- `ro-cnas-family-doctors-per-10k` (ADR-0012): family doctors paid for the whole quarter per 10,000 residents (Eurostat,
  1 January of the quarter's year; the 2026 quarters wait for Eurostat's 2026 population, reported) and per 10,000
  inhabitants by domicile (INS, 1 January of the quarter's year, 2026 included). Checked: Alba 2025-Q4 172 doctors (raw
  xlsx read with Python's standard library) / 325,260 residents = 5.29, / 361,936 by domicile = 4.75; Bucharest 976 →
  5.71 / 4.59; RO 2026-Q2 9,251 / 21,646,220 by domicile = 4.27. **No direction**: no WHO, EU or Romanian rule found
  says more family doctors per person is better. The framework contract's norms (HG 400/2014 annex 2, art. 1 (9),
  https://legeaz.net/monitorul-oficial-366-2014/hg-400-2014-aprobarea/anexa-2, checked 2026-12-03) set an "optimal"
  list of 1,800 persons per family doctor (maximum 2,200, art. 1 (8)) for planning how many doctors a UAT needs: a
  target size, not a better side, and not checked as still in force.
- Not built: point values ("Valoarea definitivă a punctelor", national only), doctors per specialty (national only).

### 3.9 National exam results (Ministry of Education) (verified 2026-12-03, built)
- **Packages** (organization `ministerul-educatiei`, found with `package_search` q=`evaluare`, `evaluarea`,
  `bacalaureat`; licence read from each package): **CC BY 4.0** for EN 2018, 2020–2026 (and `evaluare-2014`), Bac session 1
  2018, 2020–2026 and session 2 2018–2025; **OGL-ROU-1.0** (`uk-ogl`) for EN 2014–2017, 2019, Bac session 1 2014–2017,
  2019 and session 2 2014–2017. Owner decision 2026-12-03: every year is read. Attribution: `SourceRegistry.ExamResults` (CC BY) and
  `SourceRegistry.ExamResultsOgl` ("… Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0").
  No package before 2014 exists on data.gov.ro; the OGL package of EN 2014 links only to date.edu.ro, which did not
  answer (2026-12-03), so EN 2014 is read from `evaluare-2014`. Bac session 2 of 2019 is published twice
  (`…-2019-sesiunea-2`, `…-2019-sesiunea-ii`, same file); the first is read.
- **Formats**: XLSX (2014, 2018–2026; some with the export query in a second sheet); EN 2015–2016 CSV `;` with
  decimal commas (EN 2015 also has `DATA NASTERE`, never read, and "Absent" written in `MEDIA`); EN 2017 ODS only
  (320 MB `content.xml`); Bac 2015 UTF-16 tab CSV; Bac 2016–2017 comma CSV with text quoted and numbers unquoted with a
  decimal comma ("…,"Promovat",6,31"), realigned from both ends (the leading quoted columns and the last quoted field,
  `STATUS`, with the number after it, `Medie`).
- **Content**: one row per candidate, pseudonymised code. EN columns (2015–2026): `COD UNIC CANDIDAT | SEX | MEDIU |
  COD SIIIR | STATUS … | NOTA … | CONTESTATIE … | NOTA FINALA ROMANA | NOTA FINALA LB MATERNA | NOTA FINALA MATEMATICA |
  MEDIA | MEDIA V-VIII` (2022 adds location columns). EN 2014 (`evaluare-2014`): `NOTA ROMANA | NOTA LIMBA MATERNA |
  NOTA MATEMATICA | MEDIA EN | MEDIA V-VIII | JUDET`, no school and only candidates with an average: county and national
  values, no enrolment count; for 204 of 160,188 rows `MEDIA EN` is not the truncated mean of the grades (warning).
  Bac (2014–2021, 2023–2026, both sessions): `Cod unic candidat | … | Unitate (SIIIR) | … | STATUS | Medie`. Bac 2022
  session 1: `Judet | Localitate | Cod SIIIR | SCOALA | Cod | … | STATUS_FINAL | MEDIA_FINALA` (negative codes when
  there is no average). Bac session 2 of 2015: `CNP | … | SCOALA | … | STATUS_FINAL | MEDIA_FINALA` with the school as an internal number, no SIIIR code
  (`CNP` is the pseudonymised candidate code, not a personal number); not published (below).
- **Bac session 2 of 2015, school numbers (checked 2026-12-03)**: package `rezultate-bacalaureat-sesiunea-ii-2015`
  (OGL-ROU-1.0, `uk-ogl`; CSV and ODS with the same content). No list of the `SCOALA` numbers is published (data.gov.ro
  searched for "nomenclator unitati", "unitati scolare", "cod scoala"; the school networks use SIIIR and SIRUES codes only).
  The only public link is the candidate code, shared with the 2015 session 1 file (37,876 of 55,126 session 2 codes are
  there, 37,841 of them with the same specialisation, class and graduating class). Linked that way, the map is **not
  one-to-one**: of 1,489 numbers (55,126 candidates) 1,449 map one-to-one (54,277 candidates); 30 have no candidate in
  session 1 (65 candidates; e.g. 1408 (7), 1678 (6), 246 (5)); 3 are linked to two SIIIR codes (602 → 5261100781 (293),
  5261100799 (1); 855 → 5261101375 (17), 5261101511 (1); 893 → 3261101837 (2), 0261101329 (1)); 5 SIIIR codes are
  reached from two numbers (e.g. 5261100799 ← 1340 (82), 602 (1); 2961101847 ← 783 (160), 896 (3)). Requiring the same
  specialisation and graduating class does not help (31 unlinked). So 2015 session 2 is not published; the builder
  re-links on every build (`ExamSchoolCodeMap`, info `exam.school_code_map`) and would publish it if a corrected file
  mapped one-to-one. The file's national totals do match the Ministry: 55,126 enrolled, 44,770 present, 11,494 passed,
  154 eliminated (25.67 %); Ministry, August sessions table in the 2023 session 2 press kit
  (https://www.edu.ro/sites/default/files/25_08_2023_Dosar_presa_rezultate_Bacalaureat_2023_sesiune_august_IC.pdf.pdf):
  2015 55,126 / 44,770 / 10,788 before and 11,494 after appeals, 24.1 % / 25.7 %; press release of 4 September 2015 as
  reported (https://www.romaniatv.net/?p=242689): 11,493 of 44,770 present, 154 eliminated, 25.67 %.
- **Definitions** (the export queries in the 2018–2021 workbooks): `COD SIIIR`/`Unitate (SIIIR)` is the candidate's own
  school; `NOTA FINALA` = grade after appeal, else the initial grade; `MEDIA` = final average, only when > 0 (present
  at every test); Bac `STATUS` = final status (Neevaluat/Absent/Eliminat/Promovat/Nepromovat), `Medie` = final
  average. Checked on every record: EN `MEDIA` is the mean of the `NOTA FINALA` grades truncated to 2 decimals (2015–
  2026, no exception); every Bac "Promovat" has an average ≥ 6 (no exception, all years and sessions).
- **Ministry definitions**: EN "prezenți" = candidates who sat every test, share = averages ≥ 5 / present; Bac pass
  rate "se calculează din totalul candidaților prezenți, incluzând în această categorie și candidații eliminați".
- **School networks**: 2020-2021 … 2025-2026 workbooks (CC BY 4.0, `Cod SIIIR unitate` → `Cod SIRUTA unitate`) and the
  OGL-ROU-1.0 exports 2013-2014 … 2019-2020 (`Cod SIIIR` → `Cod siruta`/`Cod SIRUTA`; numbers sometimes as "1026.0" or
  without the leading zero). For 2013-2014 and 2014-2015 the "rețea" package carries the file with SIRUTA codes, for
  2015-2016 … 2017-2018 the "specializări" one (the unit exports of those years give locality names only). So every
  exam year has its own school year's network (also 2018 and 2020).
- **County from the SIIIR prefix** (observed, not documented): the first two digits of the 10-digit SIIIR code equal
  the SIRUTA county code `JUD` (01 Alba … 40 Bucharest, 51 Călărași, 52 Giurgiu). Checked against every network year
  2013-2014 … 2025-2026: 239,786 school entries with a SIRUTA code in a current UAT, 0 exceptions; 222,606 entries with
  a county column (`Judet`, 2013–2020 exports), 0 exceptions. The builder re-checks it on every build and uses it only
  when it holds, for schools in no network or no UAT: they count in their county and the country, not a UAT.
- **Placement** (share of candidates in a UAT / in a county only): EN 100 % every year 2015–2026 (2014: county only).
  Bac session 1: 99.78 % / 0.22 % (2014), 99.98–100 % in 2015–2026; session 2: 99.74 % / 0.26 % (2014), 99.97–100 %
  after. Schools in a county only: closed schools and units missing from every network (e.g. `2661104945`,
  `0461206017`, `2961201646`); none left for the national value only. Schools missing from the exam year's network are
  found in the nearest other year (reported per year; UCECOM "Spiru Haret" schools are in the 2015–2018 networks).
- **Bac sessions 1 and 2**: candidate codes link the sessions of a year (2025: 18,759 of 30,279 session 2 codes are in
  session 1, all with the same school, class, specialisation and graduating class, all but 2 not passed there; 2024:
  23,147 of 33,676; 2021: 28,730 of 38,949; 2014: 45,149 of 63,391), but about 30–38 % of session 2 candidates have no
  session 1 record (e.g. candidates who complete the school year late), so session 2 is published as separate
  indicators (`bac_s2_*`), never added to session 1.
- **Checked against the Ministry's figures** (after appeals): EN 2026 148,268 enrolled, 143,251 present, 113,316 with
  ≥ 5 (79.1 %), Cluj 90.3 %, Bucharest 92.2 %, Călărași 65.1 %; EN 2024 160,467 / 152,903 / 113,911 (74.5 %); EN 2022
  82.4 %; EN 2021 94,660 with ≥ 5; **EN 2020** 172,543 / 160,663 / 122,358 (76.2 %; Ministry, final results with the
  special stage, edu.ro/node/4424: 172,543 / 160,663 / 122,357, 76.20 %). Bac 2026 pass rate 76.9 % (file: 97,019 passed of 126,173
  present; press release: 97,020 and 69 eliminated against 70 in the file); Bac 2025 76.5 %; Bac 2024 78.2 %; **Bac
  2018** 136,864 / 123,620 / 86,163, 117 eliminated, 69.7 % (Ministry: 136,866 / 123,619 / 86,162, 117, 69.7 %);
  **Bac 2014–2017** 60.65 %, 67.82 %, 68.14 %, 72.87 % (Ministry: 60.6 %, 67.8 %, 68.1 %, 72.9 %). EN 2014: 160,188
  with an average, 113,726 ≥ 5 (71.0 %); the Ministry gave 159,953 present and 70.8 % before appeals and about 71.1 %
  after (press), so the 2014 file matches neither exactly. The open-data files were exported after the press releases;
  differences of a few candidates are left as published in the files.
- **Privacy**: published as totals only, values from fewer than 10 candidates withheld, with secondary suppression,
  which also covers a county's candidates placed in no UAT (ADR-0020).

### 3.10 ANMCS — hospital accreditation (verified 2026-12-04, built)
- Publisher: Autoritatea Națională de Management al Calității în Sănătate (ANMCS), organisation
  `autoritatea-nationala-de-managament-al-calitatii-in-sanatate`, 7 packages: `acreditarea-unitatilor-sanitare` (December
  2018, **OGL-ROU-1.0** `uk-ogl`, source `anmcs-accreditation-ogl`, C1 sentence) and `acreditarea-unitatilor-sanitare-2020`
  … `-2025` (**CC BY 4.0**, source `anmcs-accreditation`). No 2019 list. Each package: XLSX, CSV (broken text encoding),
  XML, JSON (2018 and 2023 JSON invalid). The builder finds the packages by organisation search and reads each licence.
- 2018–2022 ("USP ciclul II"): every hospital of the multi-year plan (667 / 733 / 762 / 676 rows), ANMCS code, county,
  competence class, type, ownership, free-text address, e-mail, site, cycle I and cycle II status ("Categoria II Acreditat
  cu recomandări" … "Categoria VI Neacreditat", "În proces de evaluare", "Evaluat și în curs de acreditare", 2018 a bare
  "V" 22 times, "Retras" / "Desființat" 3 rows in 2018 and 2020). 2022 numbering skips 420 and 676.
- 2023–2025: hospitals with a category (399 / 563 / 593 rows) under competence-class headings; county names in many
  spellings ("Caraş - Severin", "CARȘ-SEVERIN", "SATU-MARE"); categories as "II - ACREDITAT CU RECOMANDĂRI",
  "a III-a acreditat cu rezerve", "A V-A"; two hospital names repeat within a county (2023 Cardio Med, Mureș, III and V;
  2024 Centrul Medical Sfânta Maria, Timiș, V and VI), counted as listed and reported. No category I anywhere.
- Personal data: none read (e-mails and sites are institutional; never read). UAT level not built: a heuristic match of
  the address to a UAT of the county found a unique UAT for only 41–65 % of 2018–2022 rows, and 2023–2025 have no address.
- Dataset `ro-anmcs-hospital-accreditation` (county + national sums) and ratio `ro-anmcs-accredited-share`
  (categories II–IV ÷ II–VI, higher is better, from 2020: 2018 has only 24 categorised hospitals; RO 2025 91.7 %).

### 3.11 CNAS — providers under contract with the health insurance houses (verified 2026-12-04, built)
- Publisher: Casa Națională de Asigurări de Sănătate (CNAS), packages `lista-furnizori` (31.03.2024 and 31.03.2026) and
  `denumire-furnizori-de-servicii-medicale-pe-specialitati-si-judete` (31.03.2025, plus 20 undated lists published
  2022-05-13 and 2023-03-30, not used: no date), both **CC BY 4.0** (source `cnas-providers`).
- One .xls per type of contract (SPITAL, CLIN/ambulatoriu clinic, PARA, STOM, FARM, MF, DISPO, INGRIJIRI, AMB, RECA,
  SANATORII, PNS; 2026 sanatoria as .xlsx; 2024 pharmacies twice, identical): contract number, fiscal code, [type,] name,
  [contract kind,] `CAS-XX` house code [and name]. 42 county houses; the national AOPSNAJ house is not in the lists.
- Counted: distinct fiscal codes per house and type (pharmacies have one row per contract kind FRM/FPS; family medicine
  one per contract kind). Names (doctors' names for individual practices) are never read.
- The 2024 list named "Recuperare sanatorii" (552 providers) holds outpatient rehabilitation providers: 542 of them are in
  the 2025 RECA list; the 2024 sanatoria are a separate 14-row list. No sanatoria list for 2025.
- Dataset `ro-cnas-contracted-providers` (12 types, county + national sums, 2024–2026) and ratios
  `ro-cnas-contracted-providers-per-100k` (family medicine, dental, outpatient clinics; per 100,000 residents and by domicile).

### 3.12 INSP — hospital units and beds (checked 2026-12-04; hospital table built)
- Package `unitati-cu-paturi` (Institutul Național de Sănătate Publică, **CC BY 4.0**): county tables for 31.XII.2020 (CSV)
  and 2020–2022 (XLSX): the Ministry of Health's hospital table (same layout and scope as §3.7: units, beds, per 1,000,
  by owner; 2020 national 331 hospitals, 116,671 beds), beds by specialty, children's and TB beds, sanatoria,
  polyclinics, dispensaries, health centres, pharmacies, medico-social units, and a national series 1950–2022.
- Built (owner rule "take all public data", 2026-12-04): the hospital table of "Spitale (unitati-paturi) 2020-2022"
  (three 13-column year blocks under "AN 2020/2021/2022") adds 2020, 2021 and 2022 to `ro-ms-hospital-beds-county`
  (source `insp-hospitals`, CC BY 4.0). Same definition and coverage as the ministry's files: every year's owner columns
  (Ministry of Health, local administration, Romanian Academy) add up to the totals in all 43 rows, so no series break.
  No overlap with the ministry's years (2014–2016, 2018, 2024). The 2020 CSV equals the XLSX's 2020 block in all 43 rows
  (not read). Checked by an independent script (2021): Alba 9 / 2,049, Caraș-Severin 5 / 1,743, national 330 / 116,598;
  beds per 1,000 residents 2021 RO 6.07 and Alba 6.38 = the table's "la %o" column.
- Not built: the other tables (unit counts overlap INS TEMPO SAN101B, `ro-health-units-uat`; beds by specialty).
  CNSISP publishes no separate open download.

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

**Development regions** (`boundaries-nuts2`, ADR-0035, 2026-12-04): not the HDX adm1 layer but the union of each region's
simplified HDX counties (region = the county's NUTS code without its last digit, NUTS 2024 = GISCO `NUTS_AT_2024.csv`;
RO11 6 counties, RO12 6, RO21 6, RO22 6, RO31 7, RO32 2, RO41 5, RO42 4), so region and county edges coincide. Source
problem found: the HDX rings of Argeș, Vâlcea, Cluj and Alba touch themselves (self-intersection at a point); Nord-Vest,
Centru and Sud-Muntenia are therefore joined with `GeometryFixer` and an overlay union, reported as info. Every region's
area equals the sum of its counties' (checked with an independent shoelace script, 2026-12-04).

**UAT area** (`ro-uat-area`, 2026-12-04): the full-resolution ANCPI polygons projected to EPSG:3035 (`Geography/Laea3035`)
and measured; period = the layer's `editingInfo.dataLastEditDate` (2026-11-18). Sum of the 3,181 UATs = 238,393.88 km²,
**+3.17 km² (+0.001 %)** from INS's land fund total for 2014 (TEMPO AGR101B, 23,839,071 ha). Counties: median |difference|
0.06 %, extremes Ilfov −0.86 %, Gorj −0.52 %, Giurgiu +0.55 %, Bucharest +0.47 %. UATs differ more (Alba, 78 UATs: median
2.0 %, Scărișoara −41 %, Arieșeni +36 %): INS's per-locality land fund is a statistical record frozen at 2014, not a survey of
the boundary. An independent recomputation (GRS 1980 authalic sphere, raw GeoJSON pages, no shared code) matched every UAT
within 0.012 % (median 0.00005 %; the largest differences are polygons repaired by `GeometryFixer`). Density
(`ro-population-density`) = POP107D ÷ this area, from 2011, the first year POP107D lists every UAT of today.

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
- Built (2026-12-02, ADR-0018): overlays `osm-pharmacies` and `osm-transport-stops`, datasets `ro-osm-pharmacies` and
  `ro-osm-pharmacies-per-10k`, all ODbL, from Geofabrik's Romania PBF (data to 2026-12-01T20:58:13Z, read from the
  file header). Geofabrik's public extracts omit user names and ids. Details and counts: 05-gods-eye.md §9.1.
- Built (2026-12-04, ADR-0036): `osm-count` spec files, all ODbL, one read of the same PBF. Tags (wiki.openstreetmap.org
  Key:amenity, Key:healthcare, Key:shop pages; counts of elements in the 2026-12-01 extract):
  - `ro-osm-pharmacies`: `amenity=pharmacy` (moved from C#, unchanged, every element counted).
  - `ro-osm-health-facilities`: hospitals `amenity=hospital` or `healthcare=hospital`; clinics `amenity=clinic` or
    `healthcare=clinic`, not a hospital; doctors' practices `amenity=doctors` or `healthcare=doctor`, not a hospital or
    clinic (dentists, `amenity=dentist`, left out).
  - `ro-osm-schools`: `amenity=school`, `amenity=kindergarten`.
  - `ro-osm-supermarkets`: `shop=supermarket` (not `shop=convenience`).
  - `ro-osm-fuel-charging`: `amenity=fuel`; `amenity=charging_station` except `motorcar=no` (bicycles only) and
    `access=private|no`.
  - Except pharmacies, an element inside a larger area of the same indicator is counted once, as that area (hospital
    grounds and buildings: 91 of 962 elements; schools 364 of 4,708).
  - Ratios `-per-10k` over `ro-population-uat`; layers `osm-hospitals`, `osm-schools`, `osm-fuel-charging`.
  - `ro-osm-health-distance`: straight-line distance (not travel time) from the 2021 census grid's inhabited 1 km cells
    (GISCO, CC BY 4.0) to the nearest hospital and pharmacy; ODbL as a whole.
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
- Census 2021 by UAT, more tables (§2.1): employment (5.30), ethnicity, mother tongue, religion (2.02–2.04). Age groups,
  dwellings (7.12), activity (5.29) and birthplace (1.06) are built.
- TEMPO (built in wave 9, §2): water supplied, gas, heat, streets, green space, migration, marriages, infant deaths,
  employees, living floor area. Still open: GOS112B, LOC108B (see §2). (Dwellings completed and stock, births and deaths,
  medical staff, tourism, school population, water and sewer networks, health units and hospital beds are built, §2.)
- ONRC companies by CAEN and county (requires DB pipeline).
- Hospital beds by specialty (INSP `unitati-cu-paturi`, §3.12) and the INSP 2020–2022 hospital table for `ro-ms-hospital-beds-county`.
- CLMS CORINE land cover shares per UAT.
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
- http://statistici.insse.ro:8077/tempo-ins/matrix/LOC101B, …/POP201D, …/POP206D, …/SAN104B (verified 2026-12-02)
- http://statistici.insse.ro:8077/tempo-ins/matrix/GOS106B, …/GOS110A, …/SAN101B, …/SAN102C, …/GOS108A (verified 2026-12-03)
- http://statistici.insse.ro:8077/tempo-ins/matrix/GOS102A, …/GOS103A, …/GOS104A, …/GOS105A, …/GOS107A, …/GOS109A, …/GOS116A,
  …/GOS118A, …/POP304B, …/POP305B, …/POP307A, …/POP308A, …/POP309E, …/POP310E, …/POP210D, …/POP212B, …/POP208C, …/FOM104D,
  …/LOC103B (verified 2026-12-04); `…/matrix/matrices?lang=ro` for the list of "judete si localitati" matrices
- https://insse.ro/cms/files/Rapoarte%20de%20calitate/utilitati-publice/Utilitati-publice-de-interes-local.pdf (GOS quality report linked from the TEMPO metadata; answered 403 to a script on 2026-12-03, not read)
- https://insse.ro/cms/files/Rapoarte%20de%20calitate/sanatate/Activitatea-retelei-sanitare-si-de-ocrotire-a-sanatatii.pdf (SAN quality report linked from the TEMPO metadata; answered 403 to a script on 2026-12-03, not read)
- https://www.recensamantromania.ro/wp-content/uploads/2026/02/RPL2021_Tabel-7.12.xlsx (verified 2026-12-02, 253,259 bytes)
- https://www.recensamantromania.ro/wp-content/uploads/2026/02/RPL2021_Tabel-7.1.xlsx (verified 2026-12-02; county check only)
- https://data.gov.ro/api/3/action/package_search?fq=organization:agentia-nationala-pentru-ocuparea-fortei-de-munca (ANOFM licences, 2026-12-02)
- https://insse.ro/cms/en/content/re-use-ess-statistics
- https://www.recensamantromania.ro/rezultate-rpl-2021/rezultate-definitive/ (verified 2026-12-02)
- https://www.recensamantromania.ro/wp-content/uploads/2023/05/Tabel-1.03_1.3.1-si-1.03.2.xls (verified)
- https://www.recensamantromania.ro/wp-content/uploads/2024/08/Tabel_5.29.xlsx (verified 2026-12-04, 388,394 bytes)
- https://www.recensamantromania.ro/wp-content/uploads/2023/06/1.06_1.06.1-si-1.06.2.xls (verified 2026-12-04, 516,096 bytes)
- http://statistici.insse.ro:8077/tempo-ins/matrix/AGR101B (verified 2026-12-04)
- https://www.recensamantromania.ro/wp-content/uploads/2023/05/Tabel-1.22.xlsx (verified; used to check the name matching)
- http://statistici.insse.ro:8077/tempo-ins/matrix/matrices?lang=ro (no census matrix, checked 2026-12-02)
- https://senat.ro/legis/PDF/2022/22L684FS.pdf (bill renaming Abrămuț commune to Petreu; final enactment not checked)
- https://www.nuget.org/packages/ExcelDataReader/3.9.0 (MIT)
- https://data.humdata.org/dataset/cod-ab-rou (verified via API)
- https://www.geoboundaries.org/api/current/gbOpen/ROU/ALL/ (verified)
- https://land.copernicus.eu/en/data-policy
- https://osmfoundation.org/wiki/Licence_and_Legal_FAQ
- https://download.geofabrik.de/europe/romania.html (extract sizes, "no user names, user IDs and changeset IDs", checked 2026-12-02)
- https://insse.ro/cms/en/content/re-use-ess-statistics (INS reuse conditions: precise source quote; checked 2026-12-02)
- https://creativecommons.org/licenses/by/4.0/legalcode (§2(a)(5)(B), §3(b): adapter's licence)
- https://openfreemap.org/tos/
- https://data.gov.ro/api/3/action/package_show?id=politici-fiscale-si-bugetare-locale (licence CC-BY-4.0, resources; checked 2026-12-03)
- https://data.gov.ro/api/3/action/package_show?id=situatia-veniturilor-si-cheltuielilor-2024 (same file; checked 2026-12-03)
- https://data.gov.ro/api/3/action/package_show?id=situatia-venituri-si-cheltuieli-uat-uri-1999-2014 (OGL-ROU-1.0, 1999–2014; checked 2026-12-03)
- https://legislatie.just.ro/Public/DetaliiDocument/269485 (Law 273/2006 on local public finances, art. 5(1)(a); checked 2026-12-03)
- https://data.gov.ro/api/3/action/package_show?id=parc-auto-romania (licence `uk-ogl`, resources; 2026-12-03)
- https://data.gov.ro/api/3/action/package_show?id=spitale-unitati-paturi (CC-BY-4.0; 2026-12-03)
- https://data.gov.ro/api/3/action/package_show?id=indicatori-sintetici-unitati-paturi-personal (CC-BY-4.0, national only; 2026-12-03)
- https://data.gov.ro/api/3/action/package_show?id=date-statistice-cnas (CC-BY-4.0; 2026-12-03)
- https://data.gov.ro/api/3/action/package_search?fq=organization:autoritatea-nationala-de-managament-al-calitatii-in-sanatate (ANMCS, 7 packages, licences; 2026-12-04)
- https://data.gov.ro/api/3/action/package_show?id=lista-furnizori and …?id=denumire-furnizori-de-servicii-medicale-pe-specialitati-si-judete (CC-BY-4.0; 2026-12-04)
- https://data.gov.ro/api/3/action/package_show?id=unitati-cu-paturi (INSP, CC-BY-4.0; 2026-12-04)
- https://data.gov.ro/api/3/action/package_show?id=rezultate_evaluare_2026 and …?id=rezultate_bacalaureat_2026 (CC BY 4.0, checked 2026-12-03)
- https://edu.ro/press_rel_48_26_rezultate_finale_bacalaureat_26_prima_sesiune (Bac 2026 final results, pass-rate definition)
- https://edu.ro/press_rel_74_2025_rezultate_prima_sesiune_bacalaureat_DC (Bac 2025 final results)
- https://edu.ro/comunicat_presa_57_2024_rezultate_finale_DC_bacalaureat_prima_sesiune (Bac 2024 final results)
- https://www.edu.ro/node/1820 (Bac 2018 session 1 final results: 136,866 / 123,619 / 86,162, 69.7 %; final rates 2014–2017)
- https://www.edu.ro/node/4424 (EN 2020 final results with the special stage: 172,543 enrolled, 160,663 present, 122,357 ≥ 5, 76.20 %)
- https://www.edupedu.ro/rezultate-finale-evaluarea-nationala-2020-procentul-elevilor-cu-medii-peste-5-a-crescut-la-762-dupa-contestatii-plus-numarul-mediilor-maxime-a-crescut-cu-53/amp/ (EN 2020 after appeals, before the special stage: 172,531 / 160,468 / 122,252, 76.2 %)
- https://media.hotnews.ro/media_server1/document-2014-07-1-17588268-0-rezultate-evaluarea-nationala-2014-inainte-contestatii.pdf (EN 2014 before appeals: 165,188 enrolled, 159,953 present, 70.8 %)
- https://data.gov.ro/pages/licence (OGL-ROU-1.0)
- https://edu.ro/node/8672 (EN 2026 initial results: 148,268 enrolled, 143,251 present) and https://www.edu.ro/node/8682 (EN 2026 final: 79.1 %)
- https://agerpres.ro/2026/07/08/evaluarea-nationala-ponderea-elevilor-cu-medii-de-5-sau-mai-mari-de-5---in-crestere-cu-0-1-dupa-cont--1574148 (EN 2026 final, quoting the Ministry)
- https://www.edupedu.ro/topul-judetelor-la-evaluarea-nationala-2026-bucuresti-si-cluj-au-cele-mai-mai-multe-medii-peste-nota-5-20-dintre-candidati-au-obtinut-medii-sub-5/ (EN 2026 counties, Ministry data)
- https://tvrinfo.ro/rezultatele-finale-la-evaluarea-nationala-notele-obtinute-dupa-contestatii-sunt-afisate-astazi/ (EN 2024 final: 74.5 %, 160,467 / 152,903)
- https://www.digi24.ro/stiri/actualitate/educatie/rezultate-evaluarea-nationala-2022-ministrul-educatiei-a-anuntat-ca-peste-82-dintre-elevi-au-luat-peste-nota-5-1985883 (EN 2022: 82.4 %)
