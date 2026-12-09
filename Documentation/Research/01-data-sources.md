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
  "buget local", "executie bugetara" …, and every `mdrap` / `mfp` package): not found.** Found on 2026-12-06 on the Ministry's own site
  (dpfbl.mdrap.ro) and built: see "R (wave 20)" below.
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

- **Wave 7 ratios** (2026-12-04, `Products/Ratios/`, no direction: no cited reference): `ro-local-budget-education-per-pupil`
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

**UAT area** (`ro-uat-area`, 2026-12-04): the full-resolution ANCPI polygons projected to EPSG:3035 (`Core/Geography/Laea3035`)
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

## Wave 14 sources (2026-12-04)

Each agent adds its sources under its own heading.

### M (INS TEMPO per UAT, wave 14)

No new source: INS TEMPO-Online (`http://statistici.insse.ro:8077/tempo-ins`, licence and attribution as in `SourceRegistry.InsTempo`: INS re-use page, precise source attribution; commercial use allowed on the owner's decision of 2026-12-02). Matrices read through the existing `tempo-locality` kind, API metadata checked 2026-12-04 (locality dimension = SIRUTA code in the label):

- LOC108B building permits (7 types, 2002-2025), ART107A library readers (2011-2025), ART113A museum visitors (2005-2025), TUR101C / TUR102C accommodation units / bed places (1990-2026), SCL105B classrooms and SCL108B workshops (1993-2025), SCL110B sports fields, SCL111B swimming pools, SCL112B IT equipment (2007-2025), GOS112B local public transport vehicles (1990-2025).
- Not built: SOM101E (monthly; the loader would read "Luna …" labels as years), SCL106B, SCL107B, SCL109B (no locality dimension: macro-regions, regions, counties).

### N (TEMPO county matrices)

No new source: seven more matrices of INS TEMPO-Online (`ins-tempo`, already in `SourceRegistry`: "INS — public
statistics, reuse (commercial included) with precise source attribution", https://insse.ro/cms/en/content/re-use-ess-statistics),
read by the new `tempo-county` spec kind (`TempoCountyBuilder`). Metadata (`GET /tempo-ins/matrix/<code>`) and pivots
checked 2026-12-04; JSON metadata, CSV pivot; places by county name (and INS's development regions, macroregions not
published); annual periods only.

| Matrix | What | Places | Years | Last update (INS) | Spec |
|---|---|---|---|---|---|
| TRN104F | Road accidents with bodily injury (no casualties in this matrix) | macroregions, regions, counties | 1999–2025; light accidents only from 2005 (break flagged) | 2026-06-22 | `transport/ro-road-accidents-county` |
| TAN0131 | IGSU emergency interventions: total, urban, rural, fires, SMURD, other | counties; Bucharest and Ilfov together ("Mun. Bucuresti -incl. SAI", INS note) → published as RO32 | 2008–2025 | 2026-06-29 | `administration/ro-emergency-interventions-county` |
| POP206C | Deaths by cause (ICD-10 main groups; "din care" lines left out) | macroregions, regions, counties | 1990–2025; 1994+ published (ICD-9 groups before) | 2026-09-09 | `health/ro-deaths-by-cause-county` |
| PNS101D | Average number of pensioners (state social insurance, farmers; no total option) | macroregions, regions, counties; Bucharest with Ilfov until 1996 → RO32 | 1990–2025 (quarters left out) | 2026-09-22 | `economy/ro-pensioners-county` |
| PNS102D | Average monthly pension (state social insurance, farmers), lei | as PNS101D | 1996–2025; 2005+ published (old lei before) | 2026-09-21 | `economy/ro-average-pension-county` |
| AGR301A | Forest fund area by land category and species group, thousand ha | macroregions, regions, counties | 1990–2025 | 2026-08-05 | `environment/ro-forest-fund-county` |
| AGR306A | Timber harvested by species group, thousand m³ | macroregions, regions, counties | 1990–2025 | 2026-08-05 | `environment/ro-timber-harvested-county` |

### P (NASA FIRMS)

**NASA FIRMS active-fire detections, yearly country files** (checked 2026-12-04; built as the overlay
`firms-fire-detections` and counted by the `point-count` spec `ro-fire-detections-uat`, ADR-0045).

- URLs: `https://firms.modaps.eosdis.nasa.gov/data/country/viirs-snpp/<year>/viirs-snpp_<year>_Romania.csv` (VIIRS S-NPP,
  375 m; 2012–2025 answered 200, 2026 404 on 2026-12-04) and `…/data/country/modis/<year>/modis_<year>_Romania.csv`
  (MODIS Terra + Aqua, 1 km; 2000–2025 answered 200, 2026 404; the 2000 file starts on 2000-11-01, so the layer starts
  in 2001). Not a documented API (Research 07): a missing past year fails the overlay step (previous version kept);
  a missing latest year (not published yet) is reported as info.
- Format: CSV, header `latitude,longitude,bright_ti4|brightness,scan,track,acq_date,acq_time,satellite,instrument,
  confidence,version,bright_ti5|bright_t31,frp,daynight,type`. VIIRS confidence `l`/`n`/`h`; MODIS 0–100 %. Points,
  cut by FIRMS's own country border; Locatrix finds the UAT in ANCPI's polygons (`UatPlacing`).
- Kept: `type` 0 (presumed vegetation fire) and confidence not low (VIIRS `n`, `h`; MODIS ≥ 30 %, FIRMS's classes low
  0–29, nominal 30–79, high 80–100). VIIRS 2012–2025: 173,363 of 202,091 lines kept; MODIS 2001–2025: 106,077 of
  112,112 kept (counted on the downloaded files, 2026-12-04; the build read the same 314,203 lines).
- Licence: NASA Earthdata data use guidance
  (https://www.earthdata.nasa.gov/engage/open-data-services-software-policies/data-use-guidance), quoted in Research 07:
  "data provided from a NASA-led mission are licensed as Creative Commons Zero (CC0). While there are no restrictions on
  the use of these data, data users are very strongly urged to cite the data". Commercial use: allowed (CC0). The
  earthdata.nasa.gov pages answer 403 to automated clients (curl and WebFetch, 2026-12-04), so the quote is Research
  07's; Google Earth Engine's FIRMS catalogue page (fetched 2026-12-04) repeats NASA's terms: "NASA promotes the full and
  open sharing of all data with the research and applications communities" and asks to "follow the guidelines in the
  LANCE Citation, Acknowledgements, and Disclaimer site".
- Attribution (FIRMS acknowledgement, Research 07): "We acknowledge the use of data and/or imagery from NASA's Fire
  Information for Resource Management System (FIRMS) (https://earthdata.nasa.gov/firms), part of NASA's Earth Science
  Data and Information System (ESDIS)."
- Geo codes: none (coordinates); UAT by point in polygon. Detections include agricultural burning: "fire detections",
  never "fires".

### R (ANCPI cadastre)

**ANCPI — "Volumul datelor imobilelor gestionate la nivel de UAT"** (checked 2026-12-04; built as `ro-cadastre-uat`,
sources `ancpi-cadastre` and `ancpi-cadastre-ogl`).
- URL: https://data.gov.ro/organization/ancpi; CKAN `package_search?q=volumul&fq=organization:ancpi` → 14 packages whose
  names start `volumul-datelor-imobilelor-gestionate-la-nivel` (e.g.
  https://data.gov.ro/dataset/volumul-datelor-imobilelor-gestionate-la-nivel-de-uat-anul-2024), 72 files, one per month.
- Format: CSV 2016-02 – 2020-09 (`,` or `;`; first column `COD SIRUTA` to 2016-05, `NR_CRT` / `NR. CRT.` 2019–2020), XLSX
  2022-02 on (one sheet, every number stored as text). Columns: `SIRUTA, JUDET, UAT, TIP_PROPRIETATE (intravilan |
  extravilan), NUMAR_IMOBILE_TEREN, SUPRAFATA_CADASTRATA_HA, SUPRAFATA_UAT_HA, NR_APARTAMENTE`; two rows per UAT,
  ~6,372 rows. Resource description (ANCPI): "Numarul imobile teren - Numărul total de imobile înregistrat in acel UAT";
  "Numar apartamente - Numărul total de apartamente existent in intravilan a fiecărui UAT".
- Geo codes: SIRUTA. Bucharest is given as its six sectors (locality codes 179141–179196), three villages (160608,
  36220, 4204) stand for their communes in 2016 files: all counted in their UAT through SIRUTA's SIRSUP.
- Dates: the file name's date is the stock date. 2016 resources are titled "la data de 01 <lună> 2016"; the 2022–2024
  files `YYYYMM01_volum_date_sgg_e3.xlsx` are titled by the month before ("Ianuarie 2024" = `20240201`). **Last file:
  `20240201_volum_date_sgg_e3.xlsx`** (package `…-anul-2024` holds only it; `package_show` on 2026-12-04: metadata
  modified 2024-02-21). The research agents' "Feb 2024" (file date) and "Jan 2024" (title) are the same file.
  Months on data.gov.ro: 2016-02 – 2018-11, 2019-06 – 2020-09, 2022-02, 2022-04 – 2023-09, 2023-11 – 2024-02.
- Source defects (verified in the files): 2017-10 repeats 2016-10 and 2020-07 repeats 2020-06 value for value; 2020-02
  is ~11 % below January and March 2020 nationally (6,175 of its 6,371 rows are below January's); Oradea (26564) has an extravilan row under ARAD
  (1 property, 0.19 ha) besides its BIHOR row; Sector 6 has no extravilan row from 2018-10; the registered area is
  larger than the UAT area in 32 UATs (2016-02) to 213 (2024-02), Bucharest counted once; the UAT area column changes 698 times between published months (reported, Info).
- Licence: packages of 2019 on: CKAN `license_title` "Creative Commons Attribution 4.0", `license_url`
  https://creativecommons.org/licenses/by/4.0/ (page JSON-LD `schema:license` the same); 2016–2018 packages:
  "OGL-ROU-1.0" (`uk-ogl`, page link https://data.gov.ro/base/images/logoinst/OGL-ROU-1.0.pdf). Commercial use:
  allowed under both. Attribution: "Source: ANCPI, via data.gov.ro (CC BY 4.0)"; for OGL months the licence's C1
  sentence "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0".
- Not used: the sibling ANCPI series `dinamica-*` (county level, research 07 #2–#4).

### H (heritage)

Checked 2026-12-04. Locatrix is non-commercial for now; all three allow commercial use anyway.

- **Wikidata, Romania LMI code (P1770)**: SPARQL `https://query.wikidata.org/sparql?format=json&query=…` (one request: item, P1770, P625, Romanian and English label; about 12 MB JSON, 16 s). Licence, quoted from https://www.wikidata.org/wiki/Wikidata:Licensing: "All structured data from the main, Property, Lexeme, and EntitySchema namespaces is available under the Creative Commons CC0 License". Commercial use: yes (CC0). Geo: WGS 84 points (WKT `Point(lon lat)`), joined to UATs by point-in-polygon. Correction to Research 07 (rows 3.1b): the property for the Romanian LMI code is **P1770**; P1587 (used there, 10,168 items) is the *Slovene* Cultural Heritage Register ID. With P1770: 30,247 items with a code, 7,073 with coordinates.
- **INP Ghidul muzeelor** `https://data.gov.ro/dataset/ghidul-muzeelor-din-romania` (CKAN licence `uk-ogl`, "OGL-ROU-1.0"; 2025-10-18). Terms (https://data.gov.ro/pages/licence): users may "să refolosească informația în scop comercial sau necomercial", declaring the source, or the message "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0". EDM XML, 1,117 records, seat as text (locality, commune, county); no SIRUTA, no coordinates.
- **INP Lăcașe de cult** `https://data.gov.ro/dataset/lacase-de-cult` (`uk-ogl`, OGL-ROU-1.0; two CSVs of February 2014, the later 2014-02-20 is read). `|`-separated, 36 fields, 18,429 rows, SIRUTA of the locality on 17,071.

### E (small sources)

Both read through CKAN `package_show` (licence id re-checked on every build; a change stops the step). Checked 2026-12-04.

- **Teachers by didactic grade and county** (Ministry of Education, `ro-teachers-by-grade`, source `edu-teachers`).
  Packages on https://data.gov.ro (organisation `ministerul-educatiei`): `numarul-de-cadre-didactice-per-grad-cu-contracte-de-munca-active-la-18-08-2021`
  (school year 2020-2021, one number per county and grade, 18.08.2021; "contracte de muncă active"), `cadre_didactice_24-25`
  (2024-2025; metadata modified 2026-11-18) and `numar-cadre-didactice-preuniversitar-per-grad-didactic-in-anul-scolar-2025-2026`
  (2025-2026; modified 2026-04-27). Format XLSX, one sheet: county code (AB … B, ISO 3166-2:RO letters), grade ("Grad I", "Grad II",
  "Definitiv", "Debutant", "Fara Pregatire"), then one column per age 18-90 (2024-2025, 2025-2026) or one total (2020-2021);
  "TOTAL" rows in 2020-2021 and 2024-2025. Geo codes: county letters only (no SIRUTA, no school, no UAT). Licence: the
  publisher's pages say "LICENȚĂ: Creative Commons Attribution 4.0" (CKAN `CC-BY-4.0`,
  https://creativecommons.org/licenses/by/4.0/); CC BY 4.0 allows commercial use with attribution. Also found, not read:
  `numar-cadre-didactice-preuniversitar-per-grad-didactic-in-anul-scolar-2019-2020` (every contract since 2013, other layout);
  `situatia-conectare-cadre-didactice-la-internet-in-anul-scolar-2020-2021`. No tables found for 2021-2022 to 2023-2024.
- **PNRR-funded EV charging stations per beneficiary** (MDLPA, formerly MDRAP, `ro-pnrr-ev-chargers`, source `pnrr-ev-chargers`).
  Package `statii-reincarcare-vehicule-electrice-finantate-prin-pnrr` (https://data.gov.ro/dataset/statii-reincarcare-vehicule-electrice-finantate-prin-pnrr,
  metadata modified 2024-07-03; "Statii reincarcare vehicule electrice grupate pe UAT-uri și județe, finantate prin PNRR, C 5 si C10").
  XLSX 101,655 bytes, one sheet "Tabel stații de reîncărcare pe UAT-uri și județe": `ConcatBenefJud, Beneficiar, Județ, Statii`;
  a "<COUNTY> Total" row per county and "Grand Total" 7,673. Geo codes: UAT name + county name (no SIRUTA). Licence "LICENȚĂ:
  Creative Commons Attribution 4.0" (CKAN `CC-BY-4.0`); commercial use allowed with attribution. Beneficiaries are UATs, county
  councils ("Județul X prin Consiliul Județean X") and 14 national bodies in Bucharest (ministries, SRI, SPP and others).

### L (ANAR)

- **ANAR water cadastre (`hidrografie`)**, https://data.gov.ro/dataset/hidrografie (organisation Administrația Națională
  „Apele Române”; CKAN `metadata_modified` 2026-09-16, resources last modified 2025-02-12/13). Format: one zipped Esri
  shapefile per layer (SHP + DBF + PRJ + CPG `UTF-8`), projection Stereo70 (`Pulkovo_1942_Adj_58_Stereo_70`,
  EPSG:3844), converted by Locatrix to WGS 84 with EPSG:15995 (coordinate frame, accuracy 3 m; https://epsg.io/15995).
  Used: `cursuriaparauri.zip` (rivers, 160,142,454 B zipped, 249 MB SHP, 4,917 polylines), `lacurinaturale.zip`
  (387 polygons), `lacuriacumulare.zip` (1,933 polygons), `baraje.zip` (2,203 points). Not used yet: river basins,
  sub-basins, dikes (`diguri.zip`, polylines), river segments, springs and confluences.
  Licence: CKAN `license_id` `CC-BY-4.0`, `license_title` "Creative Commons Attribution 4.0"; commercial use allowed
  with attribution. Geo codes: none for places (the dams get `uat` from ANCPI's UAT polygons); ANAR's own cadastre codes
  (`codcadas_1`), basin administration (`denumireab`/`den_aba`), county as free text (`judet`, codes or names).
  Checked 2026-12-04 (`package_show`). Source problems reported in the build report: 5 dam importance classes and
  5 importance categories outside I–V / A–D (shown as not stated), 1 repeated dam id (`CD_1346`), 2 dams outside every
  UAT. The dam holder (`detinator`, sometimes a company or a person) is not published.
- **ANAR urban wastewater report (Directive 91/271/EEC)**, data.gov.ro package `raportare-directiva-91-271-ec` (wave M3 Q):
  12 CSVs of the 2022 report; used: the treatment plants file (1,622 rows, plants and collecting systems, some ended
  in 2021), as the `points` overlay `ro-wastewater-plants`. Licence: CKAN `CC-BY-4.0`, checked 2026-12-06. Units
  (population equivalents, m³ per year) confirmed on ANAR's register page for a plant. Source problems in the build
  report: three bytes that are not UTF-8 in one name; 2 border plants outside every UAT. The `uwwState` and
  `ISCON`/`NOTCON` fields are not published (their meaning could not be verified).

### W (rail)

Checked 2026-12-04. Built as the `rail-stations` overlay and the `ro-rail-service` dataset (`Countries/RO/Sources/Infofer/RailStations.cs`,
`RailTimetable.cs`).

| Source | URL | Format | Licence (quoted) | Commercial use | Geo codes |
|---|---|---|---|---|---|
| Railway passenger timetables, S.C. Informatică Feroviară S.A. (`infofer-timetables`) | https://data.gov.ro/organization/sc-informatica-feroviara-sa (9 packages, one per operator) | XML, schema `trnIfSchema_v4.xsd`, one file per timetable year (2026-2027 published 2026-12-02, valid 2026-12-13 – 2027-12-11) | CKAN `license_id` `uk-ogl`, shown as "OGL-ROU-1.0", for 8 packages; licence page: "Portalul data.gov.ro a integrat Licența pentru o Guvernare Deschisă - OGL ROU 1.0, emisă în 2014 de Secretariatul General al Guvernului"; the licence allows reuse "în scop comercial sau necomercial" (Research 06); attribution sentence of C1 | allowed | station code + name only (no coordinates, no SIRUTA) |
| Same, Ferotrafic TFI package (`infofer-timetables-ccby`) | https://data.gov.ro/dataset/mers-tren-2024-2025-ferotrafic-tfi | XML as above | CKAN `license_id` `CC-BY-4.0`, "Creative Commons Attribution 4.0" | allowed | as above |
| Station positions, data.gov.ro GTFS exporter (`gtfs-exporter-stations`) | https://github.com/vasile/data.gov.ro-gtfs-exporter, file `cfr.webgis.ro/stops.geojson` at commit 736dfa2 (2024-12-28) | GeoJSON points, `station_id` = timetable station code (the exporter's `gtfs-out/stops.txt` takes its coordinates from this file) | MIT: "Permission is hereby granted, free of charge, to any person obtaining a copy … to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies", keeping "The above copyright notice and this permission notice" ("Copyright (c) 2007-2025 Vasile Coțovanu"). README: "Please link back to this page if you are using this utility or the generated files in your projects" (the attribution links to the repository) | allowed | lon/lat; UAT found by Locatrix (ANCPI polygons) |

Findings:
- Operators with a 2026-2027 file: CFR Călători (SNTFC), Regio Călători, Transferoviar Călători, Interregional
  Călători, Astra Trans Carpatic, Softrans, Ferotrafic TFI. Calea Ferată din Moldova (latest 2024-2025) and Regiotrans
  Brașov (latest 2016-2017) have none: reported, not counted.
- Station codes: the exporter's `station_id` is the XML's `CodStaOrigine`/`CodStaDest` by construction (`gtfs.rb`
  writes `stop_id` from `CodStaOrigine` and looks the coordinates up in `stops.geojson` by that id). `stops.txt`
  (1,695 stops) has the same coordinates as `stops.geojson` (2,139 features) for every shared id, but lacks 6 stations
  served in 2026-27; `stops.geojson` is read.
- Calendar (`CalendarTren`): `Zile` bits 0–6 are Monday–Sunday (single-date entries fall on Sundays for bit 6, on
  Fridays for bit 4; the exporter's Ruby reads them in another order). Bit 7 appears on trains that run on public
  holidays; bits 8, 9 and 14 are not documented. Date ranges already leave out exception days.
- Calendar semantics re-checked 2026-12-05 (audit CT-02): data.gov.ro's 9 packages (organisation page and CKAN
  `package_show`) hold only `.xml` resources, with no schema or field notes; no other documentation was found. The GTFS
  exporter (`gtfs.rb`) also counts a date only inside a range with its weekday bit set. The ranges cut out exactly the
  public holidays whose weekday bit is set (R 2041/2044/2201/2204 `Zile=319` Mon–Sat keep the Sunday holidays, R
  2012/2083/2084 `Zile=863` Mon–Fri+Sun keep the Saturday ones), so a one-day entry without its own weekday bit (73 in
  the raw files, e.g. 2027-05-02) is what is left between two cuts, not a run. All 5,029 `CalendarTren` have `Tip="Da"`.
  Bit 7 with a partial week: R 4416, 7035, 7036 (`Zile=480`); 4416's ranges list weekday holidays, 7035/7036 have one
  whole-year range. Not applied (assumed, owner may overturn); reported as `timetables.holiday-bit`.
- `TipOprire`: "C" passenger stop, "N" passed, "T" technical, "A" undocumented (only at large stations with long
  dwells, read as a passenger stop). Services numbered "Auto…" are replacement buses.

## Wave 15 sources (2026-12-04)

Each agent writes only under its own heading (licence quoted from the publisher's page, URLs, what was checked).

### K (wave 15)

No new source: INS TEMPO (`ins-tempo`), Eurostat (`eurostat`) and the Geofabrik OSM extract are registered already.
Licences re-read 2026-12-04: Eurostat (https://ec.europa.eu/eurostat/web/main/help/copyright-notice): "Reuse of
statistical data, metadata, publications, and other dissemination tools published on this website for commercial or
non-commercial purposes is authorised provided the source is acknowledged." INS
(https://insse.ro/cms/en/content/re-use-ess-statistics): re-use under Law 109/2007 with "the Source of information …
very precise quoted, with reference to the title of the survey and to the year of the datasets".

- **SOM101E** (registered unemployed at the end of the month, by sex, county and locality; `ro-registered-unemployed-uat`):
  period dimension "Perioade" mixes "Anul 2010" … "Anul 2025" with "Luna ianuarie 2010" … "Luna septembrie 2026" (217
  options); INS's notes: "Datele de an sunt cele de la luna decembrie. Datele sunt disponibile incepand cu anul 2010."
  Read with the new `tempo-locality` member `yearOption: "Anul"` (the yearly options only, December's values).
- **JUS109A** (offences solved by the police and offences declined to the prosecutor's office; count) and **JUS107B**
  (the same per 100,000 inhabitants, "rata infracționalității"): `ro-offences-solved-police-county`. Source IGPR. Counted
  at the police unit that solved the case or received the complaint. "Mun. Bucuresti -incl. SAI" until 2002 (Ilfov in
  the series from 2003). Rates on the population by domicile on 1 July 2003–2011, resident population from 2012.
- **JUS104C** (people with a final conviction, by the county of the court; natural and legal persons; most serious
  offence) and **JUS107A** (per 100,000, INS's "rata criminalității"): `ro-persons-convicted-county`. Ministry of Justice
  to 2004, CSM from 2005. "Mun. Bucuresti -incl. SAI" until 2001.
- **TFT0522** (victims of domestic violence reported to the police per 100,000 inhabitants, by sex; places, "Sexe",
  years, unit: the category comes after the places, read by `tempo-county`'s new `CategoryAfterPlaces`):
  `ro-domestic-violence-victims-county`. Data from 1 February 2014 (2014 = eleven months), Law 217/2003, by the place
  the offence was reported.
- **Eurostat `crim_gen_reg`** (police-recorded offences by NUTS 3, 7 ICCS types × NR and P_HTHAB; update 2026-06-29):
  `ro-offences-by-type-nuts3`, 2015–2024. ESMS (https://ec.europa.eu/eurostat/cache/metadata/en/crim_gen_reg_esms.htm),
  Romania: "Since 2019, figures include Theft (art.228 Penal code), Aggravated theft (art.229 Penal code), Stealing for
  personal use - Total (art.230 Penal code). Offences solved by the police / declined to the Prosecutor's Office. For
  previous years the data provided included 'Burglary'." So Romania's figures are the same stage as JUS109A, and theft
  of 2019 carries a Locatrix break flag (`definition_changed`, new per-indicator `seriesBreaks` in `eurostat-regional`).
- **SCL103D / SCL104D** (school year label): "Incepand cu anul 2019 (anul universitar 2019/2020)" → INS label Y = school
  year Y/Y+1, the rule `ins-school-year-label` of `ro-pupils-per-teacher-county`. SCL104D national teaching staff, school
  year 2024/2025: kindergarten 39,337, primary and lower secondary (incl. special) 123,594, upper secondary 54,787,
  vocational 1,703, post-secondary 1,923, foremen 44 (221,388; 182,051 without kindergarten); the Ministry's 209,540
  teachers (2024–2025) fit kindergarten + pre-university, so the pupils are kindergarten + pre-university.

### Q (wave 15)

**SEAP/SICAP "Contracte" files** (`seap-contracts`, dataset `ro-seap-contracts`). data.gov.ro packages
`achizitii-publice-2022` … `-2026`, organisation `agentia-pentru-agenda-digitala-a-romaniei`. Licence, quoted from CKAN
`package_show` of each of the five packages on 2026-12-04: `license_id` "CC-BY-4.0", `license_title` "Creative Commons
Attribution 4.0" (commercial use allowed with attribution; re-checked on every build). Attribution: "Source: SEAP/SICAP
open data, Agenția pentru Agenda Digitală a României, via data.gov.ro (CC BY 4.0)".
- One contracts file per quarter, 2022 T1 – 2026 T3 (19 files, 929 MB, downloaded once in ~10 min on 2026-12-04): XLS
  (60–115 MB, 2022 T2 – 2024 T3), XLSX (7–23 MB), CSV (2023 T3 '|' UTF-8, 2023 T4 ',' Windows code page with "417,185"
  thousands separators), ODS (2026 T2, listed as ".xlsx"). 2024 T1 and T2 are listed twice (same file); 2023 T3 and T4 as
  CSV and XLS (the CSV is read).
- Four header layouts: "CUI autoritate contractanta" (2022 T1, 2025–2026), "AUTORITATE_CONTRACTANTA_CUI" (2022 T2 – 2023
  T2, no lot column, `MODALITATE_CONTRACTARE` for "Încheiat prin"), "CUI_AC" (2023 T3), "CUI" + "Incheiar prin " (2024
  xls); typos "CUI autoritate conractanta" (2022 T4); 2023 T1 has a title row above the header and calls the value
  "Valoare atribuita (RON)"; 2023 T4 names the contract date "Data publicare contract". Dates: Excel serials,
  "MM/dd/yyyy[ HH:mm:ss]", "M/d/yyyy h:mm:ss AM", and day first "dd/MM/yyyy" in 2026 T2 only (detected per file).
- A row per winner (consortium members repeat the contract's full value); a later quarter republishes an award notice
  with all its contracts again, sometimes with a revised value; framework agreements ("Cu acord cadru") carry a
  ceiling and sit beside their subsequent contracts ("Cu acord cadru subsecvent"). Read: contracts on their own +
  subsequent contracts, each once (key CUI + notice + contract number + kind + date; a later file's value wins).
- Build of 2026-12-04: 3,027,069 rows; 1,316,843 repeats within a file, 930,356 repeats across files (58,085 revised);
  left out 183,575 framework agreements (580.1 bn lei), 691 concessions (12.2 bn), 6 without value. Per year (contracts,
  lei, share of lei on a place): 2022 109,891 / 124.9 bn / 26.2 %; 2023 101,430 / 142.5 bn / 40.9 %; 2024 104,854 /
  133.1 bn / 45.4 %; 2025 101,617 / 299.2 bn / 21.0 % (ROMATSA). The rest is national bodies (ministries, agencies)
  and 1,214 authorities missing from the MF list (CNAIR, CFR, Metrorex, utilities), all summed in the build report.
- Values as the file gives them: single contracts above 5 billion lei are listed in the build report (2025 T3: ROMATSA
  125.9 billion lei for one contract, almost certainly a data-entry error; not on any place since ROMATSA is not in
  the MF list).
- No county or SIRUTA: placed by the authority CUI through the MF list below. Winners (firms or people) are never read.

**MF "Lista entităților publice"** (`mf-public-entities`). Package `listaentitatipublice`, organisation `mfp`; licence
from CKAN on 2026-12-04: `license_id` "uk-ogl", `license_title` "OGL-ROU-1.0" (commercial use allowed; attribution
sentence "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0"). Monthly XLS snapshots; the
latest (`lista_ep_portal_01112026.xls`, 4 MB, 13,485 entities) is read. Columns: Judet, CIF Entitate Publica, Denumire
Entitate Publica, Denumire UAT pe raza careia isi desfasoara activitatea, CIF/denumire ordonator principal (1) and (2).
- Town hall = a principal ordinator (no ordinator above it) named "Comuna/Oras/Municipiul/Sectorul/Primaria X" whose
  name reaches the same UAT as its seat (3,169 in the 2026-11-01 list; 5,245 town-hall institutions, 41 county
  councils, 581 county institutions, 4,449 other); institutions follow the town hall or county council in "CIF
  ordonator principal (1)"; county councils are "JUDETUL X" principal ordinators (Ilfov's is filed under Bucharest).
- Names mix spellings: "Orasul Cimpeni" / "Orasul Campeni" (Câmpeni), "COMUNA TIRNOVA" seated in "Comuna Tarnova",
  "COMUNA HEMEIUS" in "Comuna Hemeiusi"; the matcher reads the old î-for-â spelling and a/i swaps. Of 3,257 distinct
  seat names, 3,112 match exactly, 2 renamed, 126 by spelling, 6 sectors, 11 unmatched (listed in the build report).

### F (wave 15)

- **MDLPA programme money per UAT** (sources `mdlpa-programmes`, CC BY 4.0, and `mdlpa-programmes-ogl`, OGL-ROU-1.0;
  datasets `ro-saligny-allocations`, `ro-pndl-allocations`, `ro-saligny-payments`, `ro-pndl-payments`,
  `ro-pnrr-mdlpa-payments`; ADR-0046). Organisation `mdrap` on data.gov.ro (1,460 packages, 2026-12-04); package slugs are
  arbitrary ("gh", "ff", "yukk", "sasa"), so the builders search the organisation (`package_search q=saligny|pndl|pnrr`,
  `fq=organization:mdrap`) and pick packages by title. Licences (CKAN `license_title` and the package pages, read
  2026-12-04): "Creative Commons Attribution 4.0" (https://creativecommons.org/licenses/by/4.0/; commercial use allowed with
  attribution) for the Saligny list, every Saligny and PNRR payment package and the PNDL payment packages from 2020-07;
  "OGL-ROU-1.0" (https://data.gov.ro/pages/licence; commercial use allowed, C1 attribution sentence) for the PNDL I/II lists
  and the PNDL payment packages 2019-11 to 2020-06. Re-checked per package on every build; another licence skips the package.
  - Anghel Saligny full list (`lista-completa-obiective-investitii-finantate-programul-national-de-investitii-anghel-saligny`):
    `lista-completa-…-anghel-saligny.xlsx` (584 KB, uploaded 2022-11-03; the package was modified 2026-08-06 by adding
    `lista-obiective-anghel-saligny2.xlsx`, a 3-county extract (BR, GJ, SB) with the same values). 42 sheets (41 counties +
    Bucharest): `Nr. crt., ID (project), Tip U.A.T., U.A.T., Denumire obiectiv, Sume alocate de la bugetul de stat 2022-2028
    (lei)`; Constanța has no ID column, Bucharest no type column, Arad and Bihor extra empty columns. 4,671 objectives,
    51,084,020,300.17 lei (= the sum of the 42 "Total județ" rows). Types: comună/oraș/municipiu, județ/C.J. (county
    councils), ADI and parteneriat (associations, partnerships: reported). No SIRUTA.
  - PNDL I (2015–2019) and PNDL II (2017–2020) at 01.10.2018 (`lista-obiective-de-investitii-si-sume-alocate-prin-pndl-i-…`,
    `…-pndl-ii-…`): XLS 3.5 / 5.6 MB, one sheet per county (`AB` … `VN`) and per Bucharest sector (`S2`…`S6`); title
    "JUDEȚUL ALBA" / "SECTOR 3 - BUCUREȘTI", `Nr. crt., Denumirea unității administrativ-teritoriale, Denumirea obiectivului,
    Alocații de la bugetul de stat`, a "TOTAL" row. PNDL I 4,562 objectives, 15,512,002,173.79 lei; PNDL II 6,717
    objectives, 28,833,724,165.51 lei. Pre-1993 spelling ("Tîrgu", "Sînmihaiu"). Later lists exist (stadiu noiembrie 2019,
    iulie 2019) but were not used (the plan fixed 01.10.2018).
  - Payment lists: Saligny (sheet per file, `Județ, UAT, Nr. Anexa 4 MDLPA (ASA4-…), …, Valoarea solicitată ptr decontare`,
    plus OUG 87/2025 columns and designer/builder firm names, which are never read), PNDL and PNRR (`Nr. crt., Beneficiar
    ("CL X", "UAT X", "CJ X"), Suma, Explicaţii (county on the first row of each county), [Componenta], Data`; 2019 files
    put the sum first). PNRR `.xls` files carry hidden sheets "angajamente bugetare" (2014) and "ordonantare (2)": skipped.
    Overlapping files (PNDL 13–18.12.2019 and 13–20.12.2019) and duplicate resources (PNRR `6-noiembrie-2026.xls` twice):
    a payment is counted once. One package ("Plati PNI Anghel Saligny, martie 2024") holds files named "…martie-2025",
    dated by the package. Explanations misspell counties ("Teeorman", "Mehdinti", "Bistita Nasaud"), glue them to digits
    ("OUG 28/2013Dolj") or name only a Bucharest sector. The early PNRR lists (2022 to early 2023) name no county at all
    ("Transferuri PNRR cf. OUG 124/2021", beneficiaries "SIBIU", "PUIESTI", "CJ BACAU"): such a row is placed only when one
    UAT in the country has the name; a bare county name, a council or a shared name is reported. Months without any list
    are named in each dataset's notes.
  - Built 2026-12-04 (`build --only` the five ids): Saligny list 4,671 rows, 51,084,020,300.17 lei = 45,202,665,689.33 on
    UATs + 5,459,327,600.68 to county councils + 422,027,010.16 on no place (9 ADI/partnership rows). PNDL I 15,512,002,173.79
    = 13,533,613,732.94 + 1,973,961,396.12 + 4,427,044.73; PNDL II 28,833,724,165.51 = 23,730,603,618.61 + 5,069,835,012.84
    + 33,285,534.06. Saligny payments (72 files) 33,096,204,517.28 = 30,406,877,570.44 + 2,689,326,946.84 + 0 (412,550,182.21
    repeated, counted once); PNDL payments (147 files) 26,366,730,691.46 = 21,562,568,115.41 + 4,754,825,263.68 +
    49,337,312.37 (1,797,450,461.08 repeated); PNRR MDLPA payments (327 files) 21,190,139,543.19 = 20,089,553,705.47 +
    873,635,752.51 + 226,950,085.21 (312,011,021.37 repeated; on no place mostly national bodies: Apele Române, institutes,
    hospitals, universities).

### E (wave 15)

**MIPE, "Proiecte contractate"** (`https://data.gov.ro/dataset/proiecte-contractate`, read 2026-12-04; Ministerul Investițiilor și Proiectelor Europene; 119 resources, modified 2026-07-09). CKAN licence `uk-ogl`, "OGL-ROU-1.0"; licence page `https://data.gov.ro/pages/licence`: users may "să reutilizeze informația în scop comercial sau necomercial", declaring the source with "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0" and not suggesting official status. Commercial use allowed. Used as dataset `ro-eu-projects` (source `mipe-projects`), the latest cut-off file of each 2014–2020 programme: POR, POIM, POC, POCU, POAT at 31.08.2025; POCA and POAD at 31.12.2024 (POAD's own title line says 31 December 2023). Column layouts differ per programme (found by header text); POIM has a county but no locality, POAT's location is "RO"; POR writes twelve counties as plate codes (DJ, PH, ...). Money: EU funds contracted (`contracted`), payments to beneficiaries cumulative (`paid`, EU funds plus national contribution paid). The POR workbook's second sheet is a pivot of payments by SMIS code and is not used.

### R (wave 15)

**RO-ADAPT climate projections** (`roadapt`; datasets `ro-roadapt-temperature`, `-precipitation`, `-hot-days`,
`-heat-waves`, `-dry-spells`, `-heating-degree-days`; checked 2026-12-04).
- Publisher: Administrația Națională de Meteorologie (ANM) and the RO-ADAPT consortium, https://www.roadapt.ro.
- Licence (https://www.roadapt.ro/despre-licenta.php?lang=ro): "Datele publicate pe platforma RO-ADAPT sunt disponibile
  pentru utilizare/reutilizare sub termenii licenței Creative Commons Attribution 4.0" (link to CC BY 4.0); commercial
  use allowed with attribution. Terms (`despre-termeni.php`): a liability disclaimer and a privacy note only.
- Files (docs "Structură", https://www.roadapt.ro/docs/docs/date/date-structura):
  `https://www.roadapt.ro/data/table/csv/{uat,jud,reg}/<code>_<rcp45|rcp85>_year_50_19710101_21001231.csv` (https
  served; HEAD 200; Last-Modified 2023-09-18). "50" is the 50th percentile ("Datele simulate folosesc percentila 50",
  docs "Generalități"). UAT files 19–30 MB each (6 parameters × 2 scenarios: 279 MB), county 0.23–0.36 MB, region
  0.05–0.07 MB. Columns `ID,date,p50,pmin,p01,p25,p75,p99,pmax,year,month` (basic variables) or
  `ID,date,p50,pmin,p10,p90,pmax,year,month` (indices); one row per place and year 1971–2100, one decimal.
- 22 parameters (codes in "Structură"); used: `tasAdjust` (°C), `prAdjust` (mm), `txge35` (days, TX ≥ 35 °C), `hwd`
  (days of the longest heat wave), `cdd` (longest run of days with < 1 mm), `hddheat15_5` (heating degree days, base
  15.5 °C; unit not stated).
- `ID`: UAT = SIRUTA code (verified with the WFS layer `roadapt:uat_tasadjust_rcp45_…`, fields `siruta, nume, judet,
  regiune`: 3,186 rows = 3,180 of Locatrix's UATs with matching names, e.g. 153400 Năsturelu, 54975 Cluj-Napoca,
  1017 Alba Iulia, plus Bucharest's six sectors 179141–179196 instead of the municipality 179132; 4 old spellings or
  renames: Ciofringeni, Rîmetea, Rîșca, Abrămuț = today's Petreu); county = ISO 3166-2:RO letters (all 42 matched by
  value against the WFS county names); region = "1"–"8" (1 Nord-Est, 2 Sud-Est, 3 Sud(-Muntenia), 4 Sud-Vest, 5 Vest,
  6 Nord-Vest, 7 Centru, 8 București-Ilfov; matched by value over 130 years).
- Percentiles: RO-ADAPT does not say what they are taken over. Finding: across the models, not the UAT's grid cells.
  The p_min–p_max spread of mean temperature is 2.1–2.9 °C in every UAT (median 2.44): 2.26 in Moroeni (600–2,500 m),
  2.22 in Bușteni, the same 8.9–11.8 °C range in Bucharest's flat sectors, largest in flat Botoșani UATs (2.87), smallest
  on the coast (2.09); a spread across ~7.5 × 11 km cells would be near zero in a sector and many degrees in a mountain
  UAT. `pmin = p01` and `p99 = pmax` in all 414,180 rows of the tasAdjust file, and `pmin = p10` in the index files,
  which fits a small ensemble. The number of models is not stated.
- Defect: `tr` ("Numărul de zile tropicale", TX ≥ 30 °C in the docs and catalog) has lower values than `txge35`
  (TX ≥ 35 °C) in 1971–2000 (region 8: 1.0 vs 2.1 days a year), which a TX ≥ 30 count cannot; the values look like
  tropical nights (TN ≥ 20 °C). Not published; `txge35` used for hot days (owner decision open).
- The metadata says "Până la nivelul anului 2005, datele se bazează pe măsurătorile realizate de Administrația Națională
  de Meteorologie. După 2005, datele sunt complet simulate"; the years before 2005 have the same spread across the
  models as later ones, so Locatrix reads 1971–2000 as the models' reference run (bias-adjusted to ANM's data), not as
  observations.

### L (wave 15)

**APIA LPIS layers (agricultural land per UAT; ADR-0049).** Publisher: Agenția de Plăți și Intervenție pentru
Agricultură (APIA), data.gov.ro organisation `agentia-de-plati-si-interventie-pentru-agricultura`. Checked 2026-12-04.

| Package | Resource (zip) | Bytes | DBF member, rows | Fields used |
|---|---|---|---|---|
| `parcele_de_referinta_blocuri_fizice_apia_2025` | `blocuri_fizice_2025.zip` | 1,123,692,188 | `blocuri_fizice.dbf` 2.41 GB, 1,548,145 | `siruta`, `fol_pr_trn` (main use), `a0_aria` (ha) |
| `parcele_de_referinta_blocuri_fizice_apia_2026` | `strat_referinta_2026.zip` | 1,033,941,420 | `strat_referinta_2026.dbf` 2.46 GB, 1,578,510 | same |
| `parcele_agricole_agionline_apia_2025` | `parcele_fermieri_apia_agi_online.zip` | 1,614,224,679 | `ipa_2025_f.dbf` 3.10 GB, 5,733,708 | `sirsup_cod`, `cat_use`, `area` (ha) |

- Licence: CKAN `license_id` "CC-BY-4.0", `license_title` "Creative Commons Attribution 4.0"; each package page's
  `schema:license` "https://creativecommons.org/licenses/by/4.0/". Commercial use allowed with attribution. Attribution:
  "Source: APIA (Agenția de Plăți și Intervenție pentru Agricultură), LPIS reference parcels and parcels declared by
  farmers, via data.gov.ro (CC BY 4.0)". The licence is re-checked on every build (`CountySeries.RequireLicence`).
- Content (package notes): no farmer data ("Nu sunt incluse informații care ar putea conduce la identificarea directă
  a fermierilor"); Stereo70 shapefiles, UTF-8 `.cpg`. Use codes per APIA's `cat_fol_apia_2026` description: TA arable
  land, PP permanent grassland, CP permanent crops; the layers also hold PA (blocks, IPA) and TAn, PPn, CPn, TAi, PPi,
  CPi (IPA), which no APIA text explains (published as "other use codes", listed in the build report).
- SIRUTA: every row has a numeric code; 3,181 distinct codes in the blocks, 3,178 in the IPA layer, all UAT codes.
- Download: data.gov.ro answers a `Range` request with HTTP 200 and the whole file (it sends `Accept-Ranges: bytes`), so
  `RawStore` restarts rather than resumes there; measured 20–23 MB/s (45–75 s per file).
- Datasets: `ro-apia-reference-blocks` (2025, 2026), `ro-apia-declared-parcels` (2025), ratio
  `ro-apia-agricultural-share` (over `ro-uat-area`). Not used: `cat_fol_apia_<year>` (same uses as the blocks,
  Research 07 row 17), polygons (ADR-0049: attribute table only).

### V (wave 15)

Checked 2026-12-04 (CKAN `package_search` of organisation `autoritatea-electorala-permanenta`, 24 packages; prezenta.roaep.ro
by curl). Built as `ro-turnout-presidential`, `ro-turnout-parliamentary`, `ro-turnout-european`, `ro-turnout-local`,
`ro-turnout-referendum` and `ro-mayor-party` (`Countries/RO/Sources/Aep/`; ADR-0048, sensitivity `civic`).

| Source | URL | Format | Licence (quoted) | Commercial use | Geo codes |
|---|---|---|---|---|---|
| AEP packages 2009–2019 (`aep-ogl`) | https://data.gov.ro/organization/autoritatea-electorala-permanenta (presidential 2009, 2014; European 2009, 2014, 2019; parliament 2016; locals 2012; referendums 2009, 2012, 2018, 2019) | XLS (BIFF8), XLSX, CSV (UTF-8 or UTF-16), one row per polling station | CKAN `license_id` `uk-ogl`, shown as "OGL-ROU-1.0"; reuse "în scop comercial sau necomercial"; attribution sentence of C1 | allowed | SIRUTA of the station's locality or UAT (2009–2016); names only in locals 2012 (circumscription), 2018 and 2019 (matched through `UatNameMatcher`) |
| AEP packages 2020 (`aep`) | https://data.gov.ro/dataset/alegerea-senatului-si-a-camerei-deputatilor-din-6-decembrie-2020, https://data.gov.ro/dataset/alegeri-pentru-autoritatile-administratiei-publice-locale-2020 | CSV `;`, per station (locals: per station, ballot and competitor, 106.6 MB) | CKAN `license_id` `CC-BY-4.0`, "Creative Commons Attribution 4.0" | allowed | `UAT_SIRUTA` / `uat_siruta` |
| prezenta.roaep.ro (`aep-prezenta`) | `https://prezenta.roaep.ro/<election>/data/csv/simpv/presence_now.csv` (presidential 2024 r1, 2025 r1, r2; parliament 2024; European 2024; locals 2024), `…/locale09062024v2/data/csv/sicpv/pv_final_cnty_p_<county>.csv`, `…/history/data/json/elections.json` | CSV `,` | **licence not stated**: no licence or terms on the site or roaep.ro (owner O16) | unconfirmed | `Siruta` per station (a locality code, rolled up to its UAT); `uat_siruta` per UAT |

Findings:
- Turnout as AEP defines it (prezenta.roaep.ro's `presence` = `LT` ÷ `initial_count_lp`): voters on every list ÷ voters on
  the permanent lists. Older files: registered = the permanent-list column (`A`/`A1`/`a1`/"…liste permanente"/`ta`/`tal`/"1"),
  voters = all who came (`B`/`b`/`LT`/`tapu`/"2").
- Stations abroad (circumscription "STRĂINĂTATE"/"SR", SIRUTA 9999) and postal-vote bureaus belong to no UAT: counted
  apart in the build report. 2019 files have abroad stations in separate files (not read).
- Result files carry candidate names (2009 structure files, 2016/2020 column headers, 2020 "CANDIDAT INDEPENDENT-<name>",
  2024 "<candidate>-<party>-voturi"): only count columns and the party are read; a test checks no name is kept.
- Not found or not built: locals 2008 and 2016 (no file); the 2024 general mayor of Bucharest (`pv_final_cnty_pg*` 302);
  presidential 2019 (only on prezenta.bec.ro, not tried); parliament 2012 (82 MB CSV) not built this wave; partial locals
  and local referendums (by-elections) not merged.
- Locals 2012: 8 regional UTF-16 CSVs (13–43 MB, the regions' counties split unevenly), a row per circumscription or
  station, ballot (TIPPV) and competitor (CODU, DENP party, NUMEC candidate, SEX); MAN_1 = 1 on the circumscription's
  row marks the elected mayor; TUR 2 = the reruns of 24 June. Read streamed; NUMEC and SEX never read.
- European 2009 (`xsv-date.xls`, the package's only data file): exactly 16,384 rows (Excel 95's limit), cut inside
  Vâlcea's list; Vâlcea (partial), Vrancea and Bucharest are missing. The cut county is dropped and no national value is
  given for 2009 (`source.file_cut`, `value.invalid`).
- Old SIRUTA codes: Băneasa (Constanța) is 63171 in the 2020 files and 61069 in SIRUTA 2026: matched by its UAT name.
  Names that need an alias (kept privately in `AepTurnout`, for `UatNameMatcher`): 2018 spellings with î inside words,
  "23 AUG", "ALEXANDRU IOAN CUZA", "BOLDESTI GRARDISTEA", "CIUHOI" (Sâniob), "LUNGASU DE JOS", "MOVRODIN", "CIOFRINGENI".
- Check: 2024 mayors per party found per UAT = the national file's own "-mandate" column sums (3,178, every party).

### C (wave 15)

**Census 2021 identity tables 2.02 (ethnicity), 2.03 (mother tongue), 2.04 (religion), per UAT** (checked 2026-12-04).
Files `Tabel-2.02.1-si-Tabel-2.02.2.xlsx`, `Tabel-2.03.1-si-Tabel-2.03.2.xlsx`, `Tabel-2.04.1-si-Tabel-2.04.2.xlsx`
(uploaded 2023-06-30) linked from https://www.recensamantromania.ro/rezultate-rpl-2021/rezultate-definitive/; sheet x.2
holds counties and municipalities, towns and communes by name (no SIRUTA). Licence: the same as table 1.03, INS's reuse page
https://insse.ro/cms/en/content/re-use-ess-statistics, which says "the Source of information has to be very precise quoted,
with reference to the title of the survey and to the year of the datasets". Datasets `ro-census-2021-ethnicity`,
`-mother-tongue`, `-religion`: total plus all 23 groups INS lists, sensitivity identity, no direction, each group a part of the
total (ADR-0048). One cell of 2.03 (Țăndărei, Czech) reads "**" and is read as "*" (confidential).

### M (wave 15)


**Camera Deputaților (cdep.ro), deputies per constituency** (`cdep-deputies`; checked 2026-12-04; ADR-0048).
- Pages: `https://www.cdep.ro/ords/pls/parlam/structura2015.ce?idl=1&leg=<year>` (constituency menu),
  `structura2015.ce?idl=1&cir=<id>&leg=<year>` (members), `structura2015.mp?idm=<id>&cam=2&leg=<year>` (member page: group and
  "Activitatea parlamentară în cifre"), legislatures 2008, 2012, 2016, 2020, 2024; member pages for 2020 and 2024 only.
  The site's `cir` ids are not the constituency numbers (Ilfov is nr.25, `cir=42`), so constituencies are matched to
  counties by name.
- robots.txt (read 2026-12-04): `User-agent: * / Disallow: /declaratii/` only; nothing read from there.
- Licence: none stated. Legal notice (`https://www.cdep.ro/ords/pls/dic/site2015.page?id=794`): the site's texts and
  multimedia "constituie proprietatea exclusivă a Camerei Deputaţilor, iar reproducerea lor nu este autorizată decât în scopuri
  necomerciale, cu respectarea integrităţii elementelor reproduse şi menţionarea sursei". Owner's reading (2026-12-04, on legal
  advice): the lists are public information, reusable with the source named and linked, commercially too; Locatrix is
  non-commercial for now. Credit shown: "Source: Camera Deputaților, cdep.ro", linked, with the date the pages were read.
- Taken: name, party at election and now, parliamentary group, the member's page URL, the five official counters. Never
  taken: birth date or age (the member page shows a birth date), office addresses, photo, CV, committees, declarations,
  sanctions (a test fails on such a field in the artifact).
- Method: one request a second, cached in `data/raw`, generic User-Agent `Locatrix-DataPipeline/0.1`.

### N (wave 16)

**USGS earthquake summary feeds, live in the browser** (`catalog.live` `usgs-earthquakes`, credited to `usgs-comcat`;
checked 2026-12-05; ADR-0050). Not a new source: the feeds are ComCat's own summaries, same publisher and terms.
- URL: `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_{window}.geojson`, windows `hour`, `day`, `week`
  (the feed page `https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php`: each "Updated every minute").
- One request (2026-12-05 00:00 UTC, `all_hour`, `Origin: https://example.org`): `access-control-allow-origin: *`,
  `access-control-allow-methods: GET, OPTIONS`, `cache-control: public, max-age=60`, 6,683 B, 9 events, no key.
  `all_week` (1,921,542 B, 2,699 events) had none in the Romanian box that day: outside the US, USGS lists mostly the
  stronger events, so the layer is often empty ("no earthquakes in … in the area of the map").
- Licence (`https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits`, read 2026-12-05):
  "USGS-authored or produced data and information are considered to be in the U.S. Public Domain."; suggested credit
  "Credit: U.S. Geological Survey". Commercial use allowed (public domain; the page's "permission may be required" is about
  multimedia by others). The feed pages state no other terms ("Legal" links to `https://www.usgs.gov/policies-and-notices`).
- Use: fetched by the reader's browser only while a live layer is on, at most once a minute; never stored, published,
  ranked or coloured by rating. The place text is the feed's own (e.g. "7 km NNE of Ca?oca, Romania", with USGS's `?`).

### T (wave 16)

### Y (wave 16)

No new source. **MIPE "Proiecte contractate"** (above; CKAN licence `uk-ogl`, OGL-ROU-1.0, re-checked by every build) also
gives `ro-eu-projects-poim-county`: the POIM list of 31.08.2025 has the columns "Regiune" / "Județ" (English header row:
"Region", "County") next to each project and no locality; the county is where the project is carried out (CNAIR's
Timișoara–Lugoj motorway is "Timiş", its Sebeș–Turda motorway "Alba, Cluj"; CNAIR's seat is Bucharest), not the
beneficiary's seat, which the list does not give. 2,387 projects: 2,140 in one county, 228 in several, 7 in a region, 12
national ("RO"). RO-ADAPT values are published to 2 decimals from wave 16 (owner Q6).

### A (wave 16)

Checked 2026-12-05: no new source id; two more files of `aep-ogl` and eleven more presence files of `aep-prezenta`.
Elections: parliament 2012 (`ro-turnout-parliamentary`), presidential 2019 rounds 1 and 2 (`ro-turnout-presidential`), and
voters by age group and sex `ro-voters-age-sex-{presidential,parliamentary,european,local,referendum}` (12 elections
2019–2025; plan question 15, ADR-0048, civic).

| Source | URL | Format | Licence (quoted) | Commercial use | Geography |
|---|---|---|---|---|---|
| AEP parliament 2012 (`aep-ogl`) | https://data.gov.ro/dataset/alegeri-pentru-camera-deputatilor-si-senat-2012, `rezultatenivelsectieparlamentare2012.csv` (82.3 MB) | CSV `;` UTF-8, a row per station, chamber and candidate | CKAN `license_id` `uk-ogl`, `license_title` "OGL-ROU-1.0" (package_search 2026-12-05); data.gov.ro/pages/licence: "Portalul data.gov.ro a integrat Licența pentru o Guvernare Deschisă - OGL ROU 1.0, emisă în 2014 de Secretariatul General al Guvernului" | allowed (OGL-ROU-1.0: "în scop comercial sau necomercial") | no SIRUTA: the UAT's name ("Localitate") matched through `UatNameMatcher.Resolve` with localities |
| AEP presence files 2019–2020 (`aep-prezenta`) | `https://prezenta.roaep.ro/<election>/data/presence/csv/presence_now.csv` (prezidentiale10112019, prezidentiale24112019, europarlamentare26052019, referendum26052019); `…/data/csv/simpv/presence_now.csv` (locale27092020, parlamentare06122020) | CSV `,`, a row per station: lists, LP/LS/UM/LT, voters in 5 age groups × 2 sexes, voters per single year of age (never read) | **licence not stated**: the site is a JavaScript app with no licence or terms text (pages and bundle checked 2026-12-05; owner O16) | unconfirmed | `Siruta` per station; 9 stations of 2019 r1 without a code placed by `UAT` name, the county from the file's plate code |

AEP's own national totals (prezenta.roaep.ro/history/data/json/elections.json, read 2026-12-05) equal the files' sums:
presidential 2019 r1 9,359,036 voters (presence 47.66 %), r2 10,030,773 (49.87 %); European 2019 9,330,178; referendum
2019 7,913,195; locals 2020 8,420,741; parliament 2020 6,058,625. Parliament 2012: the file gives 7,694,180 voters and
18,423,066 on every list, the Central Electoral Bureau's 41.76 % (BEC's spokesperson, quoted by economica.net,
https://www.economica.net/?p=40620, read 2026-12-05: "Astfel, din totalul de 18.423.066 cetăţeni cu drept de vot, au mers la
urne un număr de 7.694.180 de alegători."); Locatrix divides by the
permanent lists (18,180,175), as for every year. The age groups add up to LT at every station except 80 (European 2019,
+2,707 voters) and 82 (referendum 2019, +2,573): reported, published as given.

### D (wave 16)

- **Senatul României, senators per constituency** (`senat-senators`): https://www.senat.ro/FisaSenatori.aspx (one page, the
  sitting legislature 2024; older ones need an ASP.NET form post). Checked 2026-12-05. No robots.txt (404). No open licence.
  Legal notice (https://www.senat.ro/default.aspx?Sel=460CF816-A7B0-453C-BC46-2AD611A221CE, "Protecţia drepturilor de
  autor"): the site's texts and multimedia are "proprietatea exclusivă a Senatului României, iar reproducerea lor nu este
  autorizată decât în scopuri necomerciale, cu respectarea integrităţii elementelor reproduse şi menţionarea sursei": the
  same words as cdep.ro's, so the owner's O12 reading applies; Locatrix is non-commercial for now. Taken: name, group,
  party, constituency, page link. Never taken: the date of birth each card shows, photo, anything else.
- **cdep.ro, alphabetical list** (same source as `cdep-deputies`, licence as there): the national-minority deputies and the
  members the constituency pages do not show. robots.txt disallows only /declaratii/ (checked 2026-12-05).

### G (wave 17)

City public transport from static GTFS (ADR-0054): spec `Countries/RO/Specs/transport/ro-city-transit.json` (kind
`gtfs-static`), one source per feed (ids `gtfs-tpbi`, `gtfs-ro-<city>`; `Sources/Gtfs/GtfsFeedSources.cs`). Checked 2026-12-05.

- **TPBI Bucharest–Ilfov** (`gtfs-tpbi`): https://gtfs.tpbi.ro/regional/BUCHAREST-REGION.zip (8,642,965 bytes,
  Last-Modified 2026-11-04; calendar 2026-10-07 to 2027-01-05; STB, Metrorex, STV, STCM, Regio Serv). **Licence not stated**:
  gtfs.tpbi.ro's index names only the association; tpbi.ro has no open-data page and its "Termeni și Condiții"
  (https://tpbi.ro/termeni-si-conditii/) grant no licence: "Conținutul (care include – fără limitare – materiale și informații
  […] meta-date […]) este proprietatea TPBI sau a părții care îl furnizează și este protejat de legislația privind
  proprietatea intelectuală" (the website's content; the feed is not mentioned). Inside the feed, `feed_info.txt` names
  FlashWeb IT as publisher, `attributions.txt` ADTPBI as authority; no licence field. Commercial use: not stated. Used on
  O16, the gap recorded; only counts per place are published.
- **external.gtfs.ro** (GTFS Inspector, "gtfs.ro" self-built feeds), 16 Romanian feeds whose calendar covered 2026-12-05
  (`metadata/feeds.stats.json`): Arad (CTP Arad), Bistrița (TRANSMIXT, EXMITIANI ANI Tour Năsăud), Brăila (Braicar), Călărași
  (Ali Trans Com), Cluj-Napoca (CTP Cluj), Constanța (CT BUS), Craiova (RAT Craiova), Dej (Transurb), Focșani (Transport Public),
  Iași (SCTP Iași), Mediaș (Meditur), Oradea (OTL), Satu Mare (Transurban), Sinaia (Transport Urban Sinaia, calendar ends
  2026-12-30), Tulcea (Transport Public), Zalău (Transurbis); 17 MB for all 17 feeds. **Licence not stated**: no licence or
  terms text on external.gtfs.ro or gtfs.ro (an empty page, "Oops Aici nu pare să se afle nimic..."); `feed_info.txt`
  names TransitData (transitdata.eu did not resolve on 2026-12-05), `attributions.txt` FlashWeb IT; no licence field.
  Commercial use: not stated. Used on O16, the gap recorded.
- Not taken yet: the Romanian feeds feeds.json lists from other publishers (mirrored at `external.gtfs.ro/mirrored/`),
  each needing its own licence read first: Sibiu, Timișoara, Brașov, Ploiești, Târgoviște, Suceava, Botoșani, Reșița, Buzău
  (city and county), Râmnicu Sărat, Odorheiu Secuiesc, Vrancea county, Galați (three operators) and Focșani's own feed. Their
  origins in feeds.json: tursib.ro, smtt.ro, cjvrancea.ro, tpfocsani.ro, gtfs.opendev.ro, GitHub (one, Brașov, an osm2gtfs
  export of OpenStreetMap: ODbL, share-alike) and codeberg.org.

### B (wave 17)

- **INS census 2021, table 7.8** ("Clădiri rezidențiale după perioada construirii și tipul clădirii rezidențiale, pe medii de
  rezidență și județe", `RPL2021_Tabel-7.8.xlsx`, 169,805 bytes, uploaded 2026-02-20), from the results page
  https://www.recensamantromania.ro/rezultate-rpl-2021/rezultate-definitive/ (the file link is found on the page, like tables
  1.03 and 7.12). Same source entry as the other census datasets (`ins-census-2021`); no new `SourceInfo`. Dataset
  `ro-census-2021-building-age` (county and country only: 183 indicators, 7,809 values) and ratios
  `ro-census-building-age-ratios` (shares built before 1991 and after 2010 among buildings of known period; 86 values).
  Checked 2026-12-05: the portal gives no licence; INS "Re-use of ESS statistics" (https://insse.ro/cms/en/content/re-use-ess-statistics,
  read 2026-12-05): re-use "under the general conditions stipulated by the Law no.109/2007", the source "very precise quoted,
  with reference to the title of the survey and to the year", and "any distorsion from the original meaning of data is not
  allowed"; commercial use allowed on the owner's decision of 2026-12-02 (section 2.1). Credit line: "Source: INS
  (www.insse.ro), Population and Housing Census 2021 (RPL2021), final results".
- **Layout read:** one sheet per county plus ROMANIA first (43 sheets: 41 counties, MUNICIPIUL BUCURESTI, ROMANIA). Per sheet the
  first row is the place's total (urban and rural together), then the four types (individual house, duplex, row house,
  apartment block), then the URBAN and RURAL rows (each with its own four type rows, also read). Bucharest has no RURAL row. Columns: total, ten periods, "informatie nedisponibila".
  Checked on the file: in all 42 county sheets and ROMANIA the ten periods plus "not available" add up to the total and the
  types add up to the total in every column; the counties add up to the ROMANIA row in every column (no difference to
  report). Bucharest's total row has one empty trailing cell, not a value.
- **Personal data:** none (counts of buildings).

### S (wave 17)

- **Senatul României, older legislatures** (`senat-senators`, same source and licence as D (wave 16)): the same page,
  https://www.senat.ro/FisaSenatori.aspx, posted as an ASP.NET form. Checked 2026-12-05: no robots.txt (404); the
  legal notice now redirects to https://www.senat.ro/juridic.aspx and still reads "reproducerea lor nu este autorizată
  decât în scopuri necomerciale, cu respectarea integrităţii elementelor reproduse şi menţionarea sursei" (non-commercial
  with the source named; Locatrix is non-commercial for now). How it works: the page's `ddLegislatura` post-back (with
  `__VIEWSTATE`, `__EVENTVALIDATION`) only refreshes the session list; each session is then listed with a
  `cmdSearch` post (legislature + `ddSesiune`). The empty `ddColegiul` select must not be sent (the site answers 302 to
  `/500.aspx`, HTTP 500). A session lists every member whose mandate had not ended before it (session 100 of 2020 lists
  CIORTEA, who took his seat in July 2024), so a legislature is the union of its sessions. The cards show a party per
  session's records but no party at election (the member page neither: "Formaţiunea politică" now only), so the party
  is the member's last listed session's; "-" and an empty "Partid:" are no party. Group lines are empty before 2024.
  Legislatures offered: 1990–2024; read from 2008 (as the deputies). 62 requests (1 GET, 4 legislature post-backs, 57
  session posts), 33 MB cached; 106 s cold at one request a second.
- Senators listed (all sessions) against the chamber's size: 2008–2012 137 (137 elected, alba24.ro on BEC); 2012–2016
  178 (176 sworn in, evz.ro); 2016–2020 142 (136); 2020–2024 151 (136: PSD 47, PNL 41, USR PLUS 25, AUR 14, UDMR 9, BEC
  via digi24.ro/europalibera.org); 2024–2028 137 (134 sitting: the site's own count on the page). The difference is
  members who replaced others. senat.ro states no size per legislature. Cluj 2020 by hand (member pages, 2026-12-05):
  BORDEI, DÎNCU (until 10.07.2024), LÁSZLÓ, OROS elected 06.12.2020; CIORTEA validated 17.07.2024 in DÎNCU's place.

### E (wave 17)

Checked 2026-12-05. **Local elections 2016** (no new source id: `aep-ogl`): turnout (`ro-turnout-local`) and the elected
mayor's party (`ro-mayor-party`, party only), owner question 4. **Local elections 2008: not found** (below).

| Source | URL | Format | Licence (quoted) | Commercial use | Geography |
|---|---|---|---|---|---|
| AEP locals 2016, 5 June (`aep-ogl`) | https://data.gov.ro/dataset/alegeri-pentru-autoritatile-administratiei-publice-locale-2014-t1 (named "…-2014-t1", titled "Alegeri pentru Autoritățile Administrației Publice Locale 2016 tur 1", created 2016-07-26): `exportpvpag1.csv` (4.4 MB, reports' first pages), `exportmandate.csv` (1.5 MB, "Lista competitorilor care au obtinut mandate"), `exportpvpag2.csv` (51 MB, votes per competitor, not read), legend `alegerilocale2016.txt` | CSV `,` UTF-8 with BOM | CKAN `license_id` `uk-ogl`, `license_title` "OGL-ROU-1.0" (package_show 2026-12-05); OGL-ROU-1.0: reuse "în scop comercial sau necomercial" | allowed | `Siruta` of the UAT (or Bucharest sector) per circumscription row |
| AEP locals 2016, 19 June (`aep-ogl`) | https://data.gov.ro/dataset/alegeri-pentru-autoritatile-administratiei-publice-locale-2014-t2 ("… 2016 tur 2"): `exportmandate-2.csv`, the 5 June list plus the two mayors of 19 June | as above | `uk-ogl`, "OGL-ROU-1.0" (2026-12-05) | allowed | as above |

Findings:
- Turnout: the circumscription rows ("Nivel" CE) of the mayor ballot ("Alegeri" PRIMARI) of `exportpvpag1.csv`, one per UAT
  and one per Bucharest sector (3,186 rows); `a1` = permanent lists, `b` = voters on every list (the legend's art. 94 and 103
  of Law 115/2015). Their sums equal the Central Electoral Bureau's national report for the mayors (`P/BEC`, Anexa 20,
  10.06.2016, in https://locale2016.bec.ro/wp-content/uploads/2016/06/Comunicat-10.06.2016.pdf, page 11, a scan read
  2026-12-05): a = 18,462,456, a1 = 18,161,493, b = 8,893,666, "Gradul de participare la vot [pct. b : pct. a(%)] 48,17 %",
  3,184 mayor mandates. Locatrix's turnout divides by the permanent lists: 48.97 %.
- Mayors: the "PRIMARI" and "PRIMAR GENERAL" rows of `exportmandate.csv` with a mandate (3,184 + 1). Per party they equal
  BEC's "Situaţia mandatelor repartizate pe partide" (https://locale2016.bec.ro/wp-content/uploads/2016/06/SIAL2016_Situatia_mandatelor_partide.xlsx,
  read 2026-12-05): total 3,184; PSD 1,677, PNL 1,081, UDMR 195, ALDE 64, independents 53, UNPR 26, PSD + UNPR 19. The
  six sector mayors are not shown; Bucharest's general mayor is "ALIANŢA ELECTORALĂ PSD + UNPR". `CandidaturaPersoana`
  (the candidate) is never read, nor an independent's `Competitor` (the name); `NumeUtilizator` (the data-entry
  operator) in the report files is never read. The vote file's winners agree with the list except two circumscriptions where
  several independents share one code (13169, 118058): the list of mandates is AEP's own result, so it is used.
- Ties: Șag (Timiș) and Vîlcelele (Buzău) elected their mayor on 19 June 2016 (art. 101 (3) of Law 115/2015, BEC's final
  results page https://locale2016.bec.ro/rezultate/): named in the build report, not merged (as 24 June 2012).
- **Locals 2008: no file found.** data.gov.ro: none of AEP's 24 packages and no `package_search` for "alegeri 2008",
  "locale 2008" (2026-12-05). prezenta.roaep.ro's list of elections starts in 2019. roaep.ro and alegeri.roaep.ro (AEP's
  results portal, where 2008 was a page built from AEP's data service `v1_local_*`) answer every request, robots.txt
  included, with a Google reCAPTCHA "Checking your browser" page (2026-12-05): not passed. The Internet Archive holds the
  page (`alegeri.roaep.ro/?alegeri=locale-2008`, 2018-12-04) without its data, and its CDX service answered 503 most of the
  day. beclocale2008.ro is a domain for sale. 2008 stays open.

### E (wave 18)

- **INS TEMPO ART101B, SCL101C, ART112A** (spec files `ro-libraries-uat`, `ro-education-units-uat`, `ro-spectators-uat`;
  existing `tempo-locality` builder, no code). Publisher: Institutul National de Statistica. Licence page
  `https://insse.ro/cms/en/content/re-use-ess-statistics` (checked 2026-12-05): "NSI Romania can allow the re-use of
  information produced by itself under the general conditions stipulated by the Law no.109/2007 and the following
  conditions: ... the Source of information has to be very precise quoted ... any distorsion from the original meaning of
  data is not allowed". No commercial-use rule stated; the owner's advice is free reuse with credit (same as the other
  TEMPO tables). Metadata read from `/tempo-ins/matrix/<code>` 2026-12-05: ART101B 2 categories (Total, Publice), 1995-,
  counties + 3,182 localities; SCL101C 13 levels, 1992-, 3,183 localities (locality values before 2013 only for primary and
  lower secondary; crèches from 2014/15); ART112A 105 localities, 2005-, sparse (missing localities are not zeros).
  SCL101C counts independent education units (not buildings), so it does not overlap `ro-school-buildings-uat` (SCL105B,
  classrooms) or `ro-school-population` (SCL103D, pupils).

### D1 (wave 20)

- INS TEMPO ART103B/ART103D (performing institutions), SCL106B (school laboratories), SCL107B (school gymnasiums): spec
  files `ro-performing-institutions-uat` (`tempo-locality`) and `ro-school-labs-gyms-county` (`tempo-county`), no code.
  Publisher: Institutul National de Statistica. Licence page `https://insse.ro/cms/en/content/re-use-ess-statistics`
  (re-read 2026-12-06): "NSI Romania can allow the re-use of information produced by itself under the general conditions
  stipulated by the Law no.109/2007 and the following conditions: the scope of the request for re-use is for creating new
  information products and services, other than the existing ones; the Source of information has to be very precise
  quoted ... any distorsion from the original meaning of data is not allowed". No commercial-use rule stated; owner's
  advice: free reuse with credit, as for the other TEMPO tables. Metadata read from `/tempo-ins/matrix/<code>` 2026-12-06:
  ART103B 1990-2017, 67 localities (matrix ended; continued by ART103D, 2018-2025, categories Total and basic units, 95
  localities); SCL106B and SCL107B 10 education levels, 1990-2025, counties and development regions (county level only: no
  locality dimension). 
- SCL109B (graduates by level and form of education, 69 levels x 5 forms) is NOT built: it has two category dimensions
  and the `tempo-county` kind reads one. See the D1 report.
- ANPIS VMG (`https://data.gov.ro/dataset/vmg`, CKAN licence `uk-ogl` "OGL-ROU-1.0"; checked 2026-12-06; the licence page
  `https://data.gov.ro/pages/licence` says datasets published earlier under OGL-ROU 1.0 stay under it) is NOT built: the
  `table` kind cannot read the 72 monthly files (see the D1 report).

### D2 (wave 20)

- `ro-wastewater-agglomerations` (overlay, `points` spec, source `anar-uwwtd`): ANAR, Directive 91/271/EEC Article 15
  agglomerations 2022, data.gov.ro package `raportare-directiva-91-271-ec` (modified 2025-05-07), CKAN licence
  `CC-BY-4.0` "Creative Commons Attribution 4.0" (commercial use allowed), checked 2026-12-06. 2,978 points, 1,337 KB
  (149 KB gzip), no tiles. Generated load is text (thousands comma, the `points` kind reads no thousands separator);
  compliance (Article 17 file) has no coordinates and needs a join, so it is not shown.
- RAN archaeological sites: moved to D5 (wave 20b), which built `ro-ran-archaeological-sites` and `ro-ran-sites-uat` from
  the 2025 EDM XML (the `points` kind reads CSV or GeoJSON only; the CSVs have decimal commas and one row per site,
  ensemble, complex and object, 29,268 rows, 16,133 sites, 6,447 with coordinates in 2017). See `### D5 (wave 20)`.

### D3 (wave 20)

- `ro-cnair-main-roads` (line overlay, module `Countries/RO/Sources/Cnair`, source `cnair-main-roads`): main roads
  outside agglomerations of the strategic noise maps (Directive 2002/49/EC art. 7, Law 121/2019), data.gov.ro package
  `drumurile-principale-din-romania-din-afara-aglomerarilor-art-7-din-directiva-2002-49-ce`, organisation Ministerul
  Mediului, Apelor și Pădurilor (metadata modified 2026-03-24). CKAN licence `CC-BY-4.0` "Creative Commons Attribution
  4.0" (commercial use allowed), checked 2026-12-06. Roads of CNAIR S.A., Consiliul Județean Timiș, Consiliul Județean
  Bihor and Primăria Voluntari: all four credited in the attribution (the file has no owner per section).
- The page: "Acest set de date reprezintă versiunea oficială [...] pentru care au fost realizate hărți strategice de
  zgomot aferente etapei a IV-a (termen 30 iunie 2022)"; "Utilizatorii au obligația de a indica în mod clar orice
  modificări aduse datelor și nu trebuie să creeze impresia că seturile de date modificate reprezintă informații
  oficiale"; "Setul de date se actualizează în 2027." The attribution says "converted and simplified by Locatrix, not the
  official version". ATOM feed (geonoise.mmap.ro, "DF1_5 Major Roads Noise Sources", EPSG:3035) and its ISO metadata
  give no temporal extent: the traffic year is not stated; period shown "Noise maps, stage IV (2022)".
- File `MajorRoadSource299_outsideagg.gpkg`, 3,715,072 bytes, read with the existing `GeoPackageReader`
  (`Microsoft.Data.Sqlite`, already a dependency: no new package, no ADR-0067). One feature table `MajorRoadSource`:
  299 LINESTRING rows (109,395 vertices) in EPSG:3035, `gpkg_contents.last_change` 2024-04-12, `inspireId_versionId`
  2024. Columns: road id, road number, section name (km range), E-road, `annualTrafficFlow` (vehicles/year, 3.0 to
  26.8 million), `length` (m). No person fields. Published: 299 sections, 256 KB GeoJSON (72 KB gzip), no tiles.
- Defects: three stated lengths with a decimal slip (A1, DN6, DN19; left out); three lines over 25 % off a confirmed
  length (A11, DN3B, DJ691; kept). Details in the module README.

### D4 (wave 20)

City GTFS feeds added to `ro-city-transit` (kind `gtfs-static`), all checked 2026-12-06; the list is the hub
`https://external.gtfs.ro/metadata/feeds.json`, which names each feed's origin URL. Counts only are published.

- Not stated (owner rule O16, recorded, commercial use unconfirmed): Sibiu (Tursib, `https://tursib.ro/trasee/gtfs`),
  Timișoara (SMTT/STPT, `https://smtt.ro/transit/gtfs/maps/smtt-timisoara-ro.zip`, valid 2026-12-07 to 2027-03-31),
  and, from `https://gtfs.opendev.ro/GTFS-<n>.zip` (a community host, root page 404): Reșița 300, Buzău Transbus 301,
  Târgoviște 306, Suceava 328, Râmnicu Sărat 322, Odorheiu Secuiesc 320, Botoșani 332. No terms text on any page.
- Brașov (RATBV): unofficial feed generated from OpenStreetMap by osm2gtfs
  (`https://github.com/szjozsef/osm2gtfs`, code GPL-3.0). openstreetmap.org/copyright: "OpenStreetMap is open data,
  licensed under the Open Data Commons Open Database License (ODbL) by the OpenStreetMap Foundation (OSMF)." ODbL
  1.0: attribution and share-alike for a derived database; Locatrix publishes counts only (a produced work) with the
  attribution; commercial use allowed.
- Galați (Transurb): unofficial feed of `https://codeberg.org/rapiteanu/public-transport`; its `LICENSE` is "Attribution
  4.0 International" (CC BY 4.0, commercial use allowed); built with OpenStreetMap data (ODbL). Valid to 2026-12-31.
- Not added: Ploiești (GTFS-305, calendar to 2080-12-31, more than the ten years the kind accepts), Buzău county coaches
  and Vrancea county (`cjvrancea.ro/gtfs.zip`) (county, not city), Tegaltrans and Navrom Bac (Galați intercity).

### R (wave 20)

**Local budgets 2015–2023, found and built (2026-12-06).** The Ministry's own page "Venituri și cheltuieli UAT",
http://www.dpfbl.mdrap.ro/sit_ven_si_chelt_uat.html (MDLPA, Direcția pentru Politici Fiscale și Bugetare Locale), links
one workbook per year, 1999–2025, of the same Annex 24 table (menu "Evoluție bugete locale"). Not on data.gov.ro (searched
again 2026-12-06: "executia bugetelor locale", "situatia veniturilor si cheltuielilor", "venituri si cheltuieli uat",
"bugete locale", "executie bugetara uat"; only `echilibrarea-bugetelor-locale`, equalisation amounts 2007–2014, and
per-institution execution packages). mfinante.gov.ro was not needed (it refused automated requests in Research 07).

| Source | URL | Format | Licence | Commercial use | Geo key |
|---|---|---|---|---|---|
| MDLPA site (`mdlpa-local-budgets-site`, raw `mdlpa-dpfbl`) | `http://www.dpfbl.mdrap.ro/venituri_si_cheltuieli_uat/<file>` (2015–2020 `Venituri_si_cheltuieli_uat_anul_YYYY_(anexa_24).xlsx`, `Centralizator_2021.xlsx`, `Centralizator2022.xlsx`, `centra2023.xlsx`) | XLSX, 47–48 sheets, 2.05–3.07 MB (HEAD 2026-12-06; 2015 2,050,908 B … 2023 3,071,142 B) | **licence not stated** (O16): the site's "Termeni și condiții" (http://www.dpfbl.mdrap.ro/termeni.html) names no licence or reuse terms; footer "Copyright © 2009 - DIRECŢIA PENTRU POLITICI FISCALE ŞI BUGETARE LOCALE - Toate drepturile rezervate" | unconfirmed | SIRUTA per row (every year 2015–2023: no row matched by name) |

- Provenance: the site's 2014 file is byte-identical to the data.gov.ro OGL one (SHA-256 `8c377f92…`); its 2024 file
  differs in bytes but its 660,822 cells equal the data.gov.ro file's except 34 working cells in row 7 above the summary
  tables. Years in a data.gov.ro package are always taken from there (licence stated); the site gives only 2015–2023.
  The site answers over http only (its https certificate is expired, issued by a Fortinet device, checked 2026-12-06).
- Layouts (headings checked on every sheet): 2015 (36 columns; one EU revenue column coded "45.02+48.02", own line;
  chapter 70.02 printed as 69.02), 2016–2018 (39; adds 11.02.09, 48.02 EU 2014–2020 and title 58), 2019–2021 (40; adds
  04.02.05), 2022 (42; adds PNRR titles 60, 61), 2023 (49; the 2024 table without 04.02.07). "Other revenue" and
  "other chapters" get their own ids per list of lines (2015; 2016–2022; 2023–2024 shares 2024's id).
- Defects (build report): 2015 summary sheets `totalORASE`, `totalCJ` (no space) and a template sheet `macheta`; 2023
  "total TARA" and Botoșani insert unnumbered working columns (a check total and its difference) between columns 1 and 2
  (dropped, reported); period titles naming the previous year (Olt, Bistrița-Năsăud, Maramureș 2019; Cluj 2022); row
  identities broken: Buzău communes 2018 and 2019 (total expenditure 0 or a few lei while titles and chapters agree,
  83 warnings each year; 41 UATs get 0 lei expenditure each year as printed), Giurgiu 2017 (51 commune rows), Suceava and
  Sibiu 2016–2017 (towns with revenue 0), Dâmbovița 2023 (many rows' revenue ≠ Σ lines by small amounts); 2022 Bucharest
  sector 1 "X" in a VAT cell (no value for that line). Values are published as printed, as for 1999–2014.
- National county-council value = Σ 41 councils equals the Ministry's "total CJ" row in every year 2015–2023.
- 2025 (`Anexa24_2025.xlsx`, 3,527,187 B, Last-Modified 2026-08-27) is six stacked sheets (revenue, titles and chapters,
  county totals and details), not one sheet per county: not read (`source.edition_not_read`), a later layout.
- Built: all 17 `ro-local-budget-*` datasets now cover 1999–2024 with no gap (detail views 2006–2024). UATs with a
  value per year: 3,181 in each of 2015–2023 (3,180 in 2014). National UAT revenue (lei): 2015 49,015,021,116; 2016
  48,151,984,508; 2017 50,751,573,639; 2018 43,866,460,578; 2019 51,894,634,893; 2020 59,322,637,810; 2021
  65,927,907,984; 2022 74,055,624,677; 2023 89,653,663,703 (2018 is lower in most counties' own subtotals; not explained
  here). County councils: 42 places per year (41 + national). Every 1999–2014 and 2024 row is unchanged.

### M2 (wave 20a)

No new source. The USGS live layer (above, wave 16) is published as `ro-usgs-earthquakes` since wave 20a (plan Q2),
with `formerIds: ["usgs-earthquakes"]` so old `live=` links still open it. The Wikidata monuments layer reads its
register (property P1770, LMI) from the Romanian pack (plan Q3); the request, and so the raw cache, are unchanged.

### D5 (wave 20)

- `ro-ran-archaeological-sites` (overlay, builder `RanSitesOverlayBuilder` in `Countries/RO/Sources/Inp/`, source
  `inp-ran`): INP, National Archaeological Repertory (RAN), data.gov.ro package `repertoriul-arheologic-national`
  (modified 2025-11-03), the Europeana EDM XML of 2025-10-14 (71,827,994 bytes, read as a stream), page checked
  2026-12-06. **Two licence statements:** the CKAN package says `uk-ogl` (OGL-ROU-1.0; data.gov.ro's licence page,
  2026-12-06: users may "să copieze, publice, distribuie informația; să adapteze informația; să refolosească informația
  în scop comercial sau necomercial", condition: state the source), but all 27,502 records of the XML say
  `edm:rights` http://creativecommons.org/licenses/by-sa/4.0/ (CC BY-SA 4.0: share, adapt, "even commercially";
  attribution and share-alike). The stricter statement is followed: source licence `CC-BY-SA-4.0`, the overlay
  published under it (like the ODbL layers, ADR-0018), credit "Source: INP ... via data.gov.ro; CC BY-SA 4.0". Locatrix is
  non-commercial; both allow commercial use. The builder fails if the package licence changes and reports records whose
  rights differ.
- Structure: `edm:ProvidedCHO` per site (27,502 sites, one per RAN code, no objects or ensembles), then `ore:Aggregation`
  (record link `https://ran.cimec.ro/?codran=<code>`, rights). Site fields read: `codul sitului`, `cod LMI 2004`
  (5,420 sites), first `dc:title`, Romanian `dc:type` and `dcterms:created` (types, periods), `dcterms:spatial` county,
  commune, locality, longitude/latitude. Never read: descriptions, `dc:creator`, `dc:contributor`, addresses, images.
- Coordinates: only 949 sites (3.5 %) have both `longitudine:` and `latitudine:` (degrees, minutes, seconds as text, a few
  with decimal seconds), against 6,447 of 16,133 sites (40 %) in the 2017 CSV: the 2025 XML has far fewer positions. The
  XML is used (newest; brief). Published: 926 points, 465 KB (63 KB gzip), no tiles (below `ro-dams`, 747 KB). Left out and
  reported: 20 positions that do not read (seconds or minutes of 60 or more, "45°43200\""), 3 outside the country (2 look
  like exchanged longitude and latitude, not corrected), 26,553 sites with no position (not placed by locality). 110 of
  the 926 (12 %) lie in another county than the record's `județ` (reported, published as is).
- 590 of the 926 have an LMI code, 397 of those are in the Wikidata monuments layer (same property id `lmi`).
- `ro-ran-sites-uat` (dataset, builder `RanSitesPerUatBuilder`, same file and source `inp-ran`, CC BY-SA 4.0): all 27,502
  records counted per UAT through the SIRUTA code of the record (`SIRUTA:`, a locality code mapped to its UAT by the
  pack), period 2025, county and country by sum; all 27,502 placed in 2,567 UATs, none without or with an unknown code.
  `ro-ran-sites-per-100km2` (ratio spec, scale 100, over `ro-uat-area`).

### D6 (wave 20)

- **ANPIS, "Raport privind ajutorul social - Venitul Minim Garantat"** (`https://data.gov.ro/dataset/vmg`, organisation
  agentia-nationala-pentru-plati-si-inspectie-sociala, modified 2025-07-24), source `anpis-vmg`, module
  `Countries/RO/Sources/Anpis`. CKAN `license_id` `uk-ogl`, `license_title` "OGL-ROU-1.0" (package_show 2026-12-06; the
  build fails if it changes). Licence page `https://data.gov.ro/pages/licence` (read 2026-12-06): "Portalul data.gov.ro a
  integrat Licența pentru o Guvernare Deschisă - OGL ROU 1.0, emisă în 2014 de Secretariatul General al Guvernului" and
  "Seturile de date publicate anterior sub licența OGL-ROU 1.0 rămân în continuare sub această licență." OGL-ROU-1.0
  (PDF downloaded 2026-12-06, 245 KB; its text could not be extracted on this machine, the terms are those quoted above in
  this file and in Research 06): reuse "în scop comercial sau necomercial", with the sentence "Conține informații publice în
  baza Licenței pentru Guvernare Deschisă v1.0". Commercial use allowed. County aggregates, no personal data.
  72 monthly CSV/TXT files (01/2018 – 12/2023, 288 KB in all), 42 county rows each; defects in the module README (two
  delimiters and number conventions, two encodings, columns by month, 04–07/2018 rows wider than the header, 11/2018 is
  the child-raising allowance, 04/2019 repeats 04/2018). Built: `ro-minimum-income-monthly` (9,828 values, 70 months),
  `ro-minimum-income-county` (387 values, 2020–2023: beneficiaries = mean of 12 months, money = sum; 2018 and 2019 lack a
  month), `ro-minimum-income-per-1000` (ratio over `ro-population-nuts3`, 172 values). No direction, no rank, money basis
  `paid`. Hand-checked: Alba 2023 mean beneficiaries 3,425.08 and 12,062,336 lei (the 12 files), Alba 2023-12 3,498,
  national 2022-02 159,753 (= ANPIS's TOTAL row).
- **INS TEMPO SCL109B** (graduates by level of education, form of education, macroregions, development regions and
  counties; 69 levels × 5 forms, 1990–2024, metadata read 2026-12-06, last update 31-08-2026). Licence as for the other
  TEMPO tables (D1 above). The `tempo-county` kind reads it with the new file member `fixed` (one option of a dimension
  besides the category): `ro-graduates-county` (69 levels at form "Total", 66,997 values) and `ro-graduates-form-county`
  (4 forms at level "Total", 6,619 values). INS's year Y is the school year Y/Y+1 (INS's note). Source defect: 1994
  evening and reduced-attendance county rows do not add up to INS's national and regional rows (reported,
  `check.sums`). Hand-checked against the pivot: Alba 2024 7,376; Cluj 2023 28,536; country 2022 504,991; Bihor 2024
  full-time 13,765.

### C (wave 21)

- **ANM daily climate grids** (`anm-climate-grids`; data.gov.ro package `date-meteorologice-zilnice-gridate`,
  organisation `administratia-nationala-de-meteorologie`; files at `https://opendata.meteoromania.ro/data/daily/<var>/
  daily_<var>_<year>.nc`). Licence re-checked 2026-12-07: `package_show` gives `license_id` "CC-BY-4.0" ("Creative
  Commons Attribution 4.0"), metadata modified 2026-06-16, 198 resources (precipitation, tmin, tmax, 1961–2026); ANM's
  portal https://opendata.geo.meteoromania.ro/ (read 2026-12-07): "Licență deschisă CC BY 4.0: reutilizare liberă,
  inclusiv în aplicații comerciale și cercetare, cu menționarea sursei ANM." Commercial use allowed with attribution.
  NetCDF-4 (HDF5) read with PureHDF 2.2.0 (MIT: nuspec `<license type="expression">MIT</license>`, no dependencies;
  ADR-0068). 195 files (1961–2025) downloaded, 7.7 GiB. The `history` attribute holds a person's name and e-mail: not
  copied. Built: `ro-climate-uat` (modelled, 1,047,800 values, 1961–2025; defects in `Countries/RO/Sources/Anm/README.md`:
  grid and observation-day change in 2023, partial cells in 2023 and 2025, a copied `description`). Hand-checked with
  h5py + shapely: Cluj-Napoca 2025 tmax 15.98 °C, Moroeni 1961 frost days 147.66, Năsturelu 2000 precipitation
  334.3 mm, Cluj county 2010 tmin 4.23 °C.

### R (wave 23)

- `ro-road-programme` (line overlay) and `ro-road-programme-km` (km per UAT, county, country; module
  `Countries/RO/Sources/Cestrin`, source `cestrin-road-programme`): CESTRIN's road construction programme for CNAIR,
  FeatureServer `https://services9.arcgis.com/HV2pGmqrtzvagcSy/arcgis/rest/services/ProgramConstructie/FeatureServer/0`
  (keyless; `query?where=1=1&outFields=*&outSR=4326&f=geojson`, paged by `resultOffset`/`resultRecordCount` 1,000,
  ordered by `objectid`; the count from `returnCountOnly` must match). Checked 2026-12-08.
- Licence: web-map item `210f9dcdbeaf48349e3ed19e92ee2f19` ("Transparență", owner `cestrin`, public):
  `"licenseInfo": null`, `"accessInformation": null`; feature-service item `c9936c41e2ae4440880efeecfeafd9f3`:
  `"licenseInfo": ""`, `"accessInformation": ""`; layer and service `copyrightText` empty. No terms anywhere: kept as
  "licence not stated", commercial use "unconfirmed", credit "public information, reusable with credit (Law 179/2022)"
  (owner's decision, INS by phone, Research 06).
- Layer: 225 polylines (206 LineString, 19 MultiLineString; 204,747 vertices; 7.7 MB GeoJSON), `editingInfo.lastEditDate`
  2026-12-07 08:41 UTC; every feature's created/edited date is the same (the layer was reloaded), so no date per
  section. 16 categories (`categorie_drum`) mapped to six stages, 8 ranks (`rang_drum`) to six classes (tables in
  `RoadProgrammeSource`). Not published: `created_user`, `last_edit_user` (accounts) and `sursa_geometrie` (names the
  people who sent each drawing); `observatii`, `detalii_procedura`, `antreprenor` scanned: companies and public bodies
  only.
- Defects (build report): `an_deschidere` free text (60 blank, 119 years, 8 dates, 11 "ESTIMAT", 27 unread in 24
  texts: months, stages, several dates); 31 of 83 sections in use have no read year, so no series of km opened per
  year; 64 of 197 sections drawn over 10 % off their published length (schematic lines of planned projects, also some in
  use, e.g. A3 object 8291: 15.691 km stated, 3.22 km drawn); 28 lengths blank or text; 18 km beyond the border or the
  coast (Prut bridge at Ungheni, Mangalia and Sighetu Marmației bypasses); old whole-road lines (objects 1, 57, 66–70)
  drawn under newer per-section lines: 137 km of the same stage counted once.
- Published 2026-12-08: overlay 225 sections, 636 KB (175 KB gzip; 14,836 vertices after 10 m simplification);
  km dataset 25 indicators × 3,224 places, 3.9 MB; ratio `ro-road-programme-density` (motorways and expressways in use
  per 1,000 km², with `ro-uat-area`), 196 KB. In use: 1,379.2 km of motorway, 145.1 km of expressway.

### P (wave 23)

- **CESTRIN roadside layers** (`cestrin-roadside`; ArcGIS Online items of owner `cestrin`, found with
  `https://www.arcgis.com/sharing/rest/search?q=owner:cestrin&num=100&f=json`, 43 items, read 2026-12-08; data from
  `https://services9.arcgis.com/HV2pGmqrtzvagcSy/arcgis/rest/services/<Layer>/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson`).
  Licence: `sharing/rest/content/items/<id>?f=json` of the four items gives `licenseInfo` "" (empty) and
  `accessInformation` "" on all four, `access` "public"; so "licence not stated", commercial use "unconfirmed", credit
  "public information, reusable with credit (Law 179/2022)" (owner's decision, Research 06). Layer last-edit dates
  (`editingInfo.lastEditDate`): `ParcariPublic` 2020-04-09 (927 points), `SpatiiServiciiPublic` 2020-03-24 (74),
  `BenzinariiParcariCNAIRPublic` 2020-09-07 (76), `BezinariiPublic` 2020-04-23 (493). The fuel layer is
  `BezinariiPublic` (misspelled; `BenzinariiPublic` answers 400 "Invalid URL"); its 493 stations carry LPG, electric
  charging, vignette and toll flags. Built as `points` overlays `ro-cestrin-parking`, `ro-cestrin-service-areas`,
  `ro-cestrin-cnair-fuel-parking`, `ro-cestrin-fuel` (no code; ADR-0061), period 2020, each with "Snapshot: layer last
  edited <date>" in its notes. Not published: `descriere`, `beneficiar` (operator companies, some named after a
  person) and `avizate_neavizate` (permit references) of the fuel layer; the constant `intersectie_culoar` and the
  two-row `opriri`. The layers have no legend: the 1/0 flags of the service areas are read as present/absent (stated
  in the notes). Source defects reported in the notes: 22 fuel stations marked `DEZAFECTATA` (decommissioned) are
  still in the layer; the placed UAT's county differs from the layer's own county for 29 parking points and 2 fuel
  stations (boundary points or the layer's county is wrong; both shown as published). Hand-checked on the service:
  parking 4365 (PLOSCA, DN6 km 106+504, 400 m², Teleorman), service area 1 (A1 km 056+035, Dâmbovița, parking 1, fuel
  0), fuel 28964 (DN2 383+490, Suceava, LPG 0, vignette DA).

### S (wave 23)

- **SITUR registers** (`situr-tourism`, `Countries/RO/Sources/Situr/`, ADR-0076). Open-data page
  https://se.situr.gov.ro/OpenData/OpenDataMain ("Structuri autorizate"), exports
  `https://se.situr.gov.ro/OpenData/ExportToExcel?type=<list>` (XLSX, one sheet: title "… - ACTUALIZATĂ LA 08.12.2026",
  header, rows). Licence: **none stated** — read 2026-12-08: no licence, terms of use or reuse text on OpenDataMain or
  on any OpenDataList page; each card says only "Ultimul update: 08.12.2026". Used as public information, reusable with
  credit (Law 179/2022; INS by phone 2026-12-08, Research 06); commercial use unconfirmed. 13 lists (2026-12-08):
  `listaCazari` 32,394 rows, `…Radiate` 4,932, `…Retrase` 20; `listaAlimentatie` 9,077, `…Radiate` 2,471, `…Retrase`
  14; `listaAgentii` 3,109, `…Radiate` 140, `…Retrase` 19; `listaCentreInformare` 117; `listaGhizi` 9,395 (no county
  or locality: not counted); `listaPartii` 237; `listaStatiuni` 201. `rootaccounts` is a login page. Two static XLSX
  on the page are not read (cross-border agency operators: 11 foreign firms; temporary guides: 9 people from other EU
  states). Rows are placed by county + locality names through `UatNameMatcher` (accommodation: 32,292 of 32,394
  placed). Built: `ro-situr-accommodation` (31 indicators), `ro-situr-food-service`, `ro-situr-travel-agencies`,
  `ro-situr-delisted`, `ro-situr-information-centres`, `ro-situr-ski-slopes`, `ro-situr-resorts`; two-source check
  `ro-accommodation-ins-situr` (TEMPO TUR101C vs SITUR units with ≥ 5 bed places, per county). Hand-checked against
  the XLSX: Brașov county 3,116 units (3,120 rows, 4 on no place) and 52,647 bed places; Bucharest 894 agencies;
  Mangalia 6 resorts. Defects: `Countries/RO/Sources/Situr/README.md`.

### T (wave 24)

- **Official business statistics by spec files** (no C#; `Countries/RO/Specs/economy/`, ADR-0077): the counts INS and
  Eurostat publish, the reference for the register counts (ADR-0042). TEMPO (`ins-tempo`), matrices read on
  2026-12-09 at `http://statistici.insse.ro:8077/tempo-ins/matrix/<code>`; licence: public statistics, reuse with
  precise source attribution (Law 179/2022 art. 2; INS re-use page https://insse.ro/cms/en/content/re-use-ess-statistics);
  credit "Source: INS (www.insse.ro), TEMPO-Online", data unaltered; commercial use set to allowed by the owner
  2026-12-02, INS's written reply awaited (R-03). Eurostat (`eurostat`): "Reuse of statistical data, metadata,
  publications, and other dissemination tools published on this website for commercial or non-commercial purposes is
  authorised provided the source is acknowledged" (https://ec.europa.eu/eurostat/web/main/help/copyright-notice,
  read 2026-12-09; Commission Decision of 12 December 2011).
- **TEMPO, kind `tempo-county`** (county, development region, country; 2008-2024, `INT101Y` 1993-2024; CAEN Rev.2):
  `ro-ins-int101o-enterprises-county` (INT101O active enterprises, total + 18 sections, size class fixed to Total),
  `ro-ins-int101o-size-county` (the same matrix by 4 size classes, all activities), `ro-ins-int101r-local-units-county`
  (INT101R), `ro-ins-int101y-entrepreneurs-county` (INT101Y family enterprises and authorised natural persons, counted
  as units; "Mun. Bucuresti -incl. SAI" 1993-1996 to the region), `ro-ins-int102d-staff-county` (staff of local units),
  `ro-ins-int104d-turnover-county`, `ro-ins-int105d-gross-investment-county`, `ro-ins-int105e-net-investment-county`
  (million lei, current prices, nominal). Size class fixed to Total in all but the size file (one category dimension per
  file, R-14). INT102D, INT104D, INT105D and INT105E use a different activity list (total, 01, 02, 03, an INS aggregate
  "Total industrie, constructii, comert si alte servicii", B-J, L+M+N together, P, Q, R+S); no section K.
- **Source facts measured on 2026-12-09:** in INT102D/104D/105D/105E the lines TOTAL and 01-03 exist for 2008-2012 and
  for the country and development regions only, no county rows (so no county total of all activities; the per-1,000
  staff ratio uses the aggregate line). INS rounds to whole million lei: a region differs from its counties by 1 in about a
  third of the line-years (turnover aggregate 44 of 136 nuts2 values, investment 50 and 43), so no `sumsTo` is declared
  for the three money files (comments in the files). 916-920 county-year values in the investment files and 784 in
  turnover are confidential ('c') or missing: left out, reported by `value.invalid`. INT101Y: INS's RO21 2013 value
  5755 against 5760 summed (kept, `check.sums` warning). INT101O/R and INT102D give 4 macroregions with no NUTS 1 level
  (info). No `MoneyBasis`: the four values (allocated, contracted, paid, executed) describe public money; firms'
  turnover and investment fit none, so the unit says "million lei, current prices" and the notes say nominal.
- **Eurostat, kind `eurostat-regional`** (NUTS 3, NUTS 2, country; 2008-2020; table last updated 2024-01-10):
  `ro-eurostat-bd-nuts3` (`bd_hgnace2_r3`, `nace_r2` B-S_X_K642 = business economy except holding companies: active,
  births, deaths, survivors after 3 years, high-growth enterprises, employees, birth, death, 3-year survival and
  high-growth rates; the other NACE lines of the table are not read), `ro-eurostat-bd-size-active-nuts3` and
  `ro-eurostat-bd-size-births-nuts3` (`bd_size_r3`, total, 0, 1-9 and 10+ employees; indicators V11910, V11920).
  `check.sums`: deaths 2011, country 110789 against 110677 summed (Eurostat's own values, kept).
- **Ratios** (`ro-ins-business-per-1000`, kind `ratio`): active enterprises, local units and staff of local units
  (aggregate line, see above) per 1,000 inhabitants by domicile (`ro-population-uat`, INS POP107D): 2,193 values
  (counties and country, 2008-2024); the 8 development regions have no domicile population, reported
  `derived.missing-denominator` (136 region-years per ratio).
- **Hand-checked 2026-12-09:** INT102D Bihor 2008, line G: 34,256 published and in the TEMPO answer; Eurostat
  `bd_hgnace2_r3` Bihor 2019: 30,795 active and 3,699 births, same as the API; Maramures (RO114) 2023: 14,398 enterprises
  over 512,137 inhabitants = 28.1136 per 1,000 (published 28.1136).
- Sizes of the published files: 600 KB (INT101O, INT101R), 148 KB (size), 184 KB (INT101Y), 400-504 KB (staff, money),
  288 KB (Eurostat) and 96 KB each (size files), 104 KB (ratios). Not read: INT101O/INT102D by size class and activity
  together (one category dimension per file), the other NACE lines of `bd_hgnace2_r3`.

### R (wave 24)

- **ONRC trade register** (`onrc-firms`, `Countries/RO/Sources/Onrc/`, ADR-0077, DPIA Research 13). data.gov.ro
  organisation `onrc` (84 packages, monthly since 2025): the newest `firme-DD-MM-YYYY` and the `nomenclatoare-` package
  of the same date, found by CKAN `package_search` on every build. Read 2026-12-09: `firme-03-12-2026` ("Firme
  înregistrate la Registrul Comerțului până la data de 03.12.2026") and `nomenclatoare-03-12-2026`: `license_id`
  "CC-BY-4.0", `license_title` "Creative Commons Attribution 4.0", `license_url`
  https://creativecommons.org/licenses/by/4.0/ (also the page's `schema:license`); commercial use allowed with
  attribution; the builder refuses another licence. Files read: `OD_FIRME.CSV` (698,962,892 B, 4,245,950 rows; six
  columns kept, name/CUI/EUID/address/web skipped at parse time), `OD_STARE_FIRMA.CSV` (92,675,845 B, 4,689,490
  lines), `OD_SUCURSALE_ALTE_STATE_MEMBRE.CSV` (235 branches), `N_STARE_FIRMA.CSV` (197 codes). Never downloaded:
  `OD_REPREZENTANTI_LEGALI`, `OD_REPREZENTANTI_IF`; not read: `OD_CAEN_AUTORIZAT` (owner question 6). UTF-8 with BOM,
  CRLF, `^`. Seats placed by `UatNameMatcher`: 4,238,727 of 4,241,241 firms (99.94 %), 99.98 % of firms in operation;
  2,338 `***localitatea negasita***`, 158 without county, 16 blank, 2 unmatched (counted in county/country totals only).
  One state per firm by precedence removed → insolvency/bankruptcy → dissolution/liquidation → temporarily inactive →
  in operation → other (`OnrcStates`): 2,193,690 / 23,536 / 85,062 / 139,372 / 1,799,323 / 258. Built:
  `ro-onrc-registrations` (1991–2025 by form group), `ro-onrc-firms-by-state`, `ro-onrc-firm-age` (bands, median age),
  `ro-onrc-foreign-parent` (1,208 firms in operation with a parent abroad; 235 EU branches), ratios
  `ro-onrc-firms-per-1000`, `ro-onrc-registrations-per-1000`, `ro-onrc-sole-trader-share`. Hand-checked against the raw
  files: Ciugud (Alba) 868 firms, 421 in operation, 58 registered in 2025; Cluj-Napoca 123,096 / 53,895 / 4,328;
  Bucharest 781,215 / 355,947 / 34,103 (781,200 "Bucureşti Sectorul N" + 15 "Municipiul Bucureşti"). Defects:
  `Countries/RO/Sources/Onrc/README.md`.

### F (wave 24)

- **MF annual financial statements** (`mf-statements` CC-BY-4.0, `mf-statements-ogl` OGL-ROU-1.0;
  `Countries/RO/Sources/Mf/`, ADR-0077, Research 13). data.gov.ro organisation `mfp`, packages
  `situatii_financiare_2008` … `_2025` (2023: `situatii_financiare2023`; 2024: `situatii_financiare_2024_actualizat`,
  which wins over `_2024`: modified 2026-06-24, 82.8 MB UU file against 77.2 MB, the late filers added). CKAN (read
  2026-12-09): 2008–2018 `license_id` "uk-ogl", `license_title` "OGL-ROU-1.0", https://data.gov.ro/pages/licence
  (commercial use allowed; attribution "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0");
  2019–2025 "CC-BY-4.0", "Creative Commons Attribution 4.0" (commercial use allowed with attribution). Description
  file (`descriere-fisiere-web.txt`): UU = abbreviated balance sheets, BL_BS_SL = long and short balance sheets and
  annual reports, IR = IFRS filers; also ONG, banks, insurers, brokers, IFN, IP/IEME, pension funds, SIF, VM, VS and
  the guarantee fund (other layouts, left out). Layouts read from each `.csv` specification: BL 21 columns 2008–2015
  (both patrimonies), 20 from 2016; UU 19 columns 2011–2015, 20 from 2016; IR 20 (2012–2015, public patrimony), 19
  (2016–2017), 20 (2018–, "Patrimoniul regiei;12"). 2008: `web2008.txt`, 2009–2010: `webblbsslan`, 2011–2020: files
  MF republished in the 2020/2021 packages (latest per year and type wins). Filers per year: 664,251 (2008) …
  968,703 (2024), 918,333 (2025, filing still open). Value defects left out and reported: a money line of 10^12 lei
  or more drops the statement; an employee count below 0 or above 100,000 is read as 0.
- **ANAF taxpayer identification** (`anaf-identification`, CC-BY-4.0): package
  `date_de_identificare_platitori_actualizate_iunie_2026` (`license_title` "Creative Commons Attribution 4.0", read
  2026-12-09), halves `…_2026_a_actualizat_iulie.txt` (427,574,927 B) and `…_b__actualizat_iulie.txt`
  (447,033,823 B), UTF-8 with BOM, '^', 2,647,764 tax codes (1,829,045 PJ, 818,693 PF). Older yearly packages: 2021
  (`informatii_fiscale18-06-2021.csv`, 378.5 MB, quoted CSV, lower-case names) read as a fallback for firms the 2026
  file no longer lists (242,496 more codes, 2,890,260 in all; seats in a UAT 2,848,322, county only 22,598,
  no county 19,340); 2022 (two CSVs), 2023–2024 (zips), `date_identificare_062025` (no resources) and the 2018–2020
  per-county files (no header row) not read. Kept per row: tax code, unit type, PJ/PF, locality, sector, county,
  dates, state, VAT; never name, street, number, phone, fax, postcode. `DATA_RADIERE` is set on ~1 % of rows (14–830
  per year, 1992–2026), so it is no record of closures: `ro-anaf-deregistrations` not built (owner question).
- Built: `ro-mf-statements` (filers, loss-making filers, 21 lines), `ro-mf-statements-caen` (21 sections × filers,
  employees, turnover, 2008–2024; 2025 mixes CAEN Rev.2 and Rev.3), `ro-mf-statements-ratios` (turnover per employee,
  employees per 1,000 inhabitants, loss-making share). Filers ANAF no longer lists count in the national total only:
  308,041 of 664,251 in 2008 (19.8 % of net turnover), 105,734 in 2020 (1.4 %), 38,244 in 2024 (0.2 %). Defects:
  `Countries/RO/Sources/Mf/README.md`.

### H (wave 24)

- **ONRC snapshot history** (`onrc-firms-ogl` OGL-ROU-1.0, `onrc-firms` CC-BY-4.0; `Countries/RO/Sources/Onrc/`,
  agent H). data.gov.ro organisation `onrc`, `package_search fq=organization:onrc rows=200` (read 2026-12-09): 84
  packages, 63 holding a complete firm snapshot, 2013-10-21 to 2026-12-03 (date from the title "… până la data de DD lună
  YYYY" / "DD.MM.YYYY" or the name `firme-DD-MM-YYYY`). CKAN licence per package: `license_id` "uk-ogl",
  `license_title` "OGL-ROU-1.0", https://data.gov.ro/pages/licence (packages up to `…data_de_02mai2020`; commercial use
  allowed; attribution "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0") and "CC-BY-4.0",
  "Creative Commons Attribution 4.0" (from 01 August 2020; commercial use allowed with attribution); read on every
  build, any other value fails the step.
- Chosen (closest to 1 January within 70 days, plus the newest): 2014-02-03, 2015-01-31, 2016-02-01, 2017-01-31,
  2018-01-31, 2019-02-01, 2020-02-03, 2020-12-08, 2021-12-09, 2023-01-07, 2024-01-07, 2024-12-18, 2026-01-09,
  2026-12-03. Downloaded: 83 files, 7,423,341,772 bytes, about 20 minutes, one request at a time (2014–2015 files at
  `http://data.gov.ro/storage/f/…`, redirected to https). Never downloaded: `OD_REPREZENTANTI_*`, `OD_CAEN_AUTORIZAT`.
- Layouts (from the headers): 2014–2017 `|`, `DENUMIRE|CUI|COD_INMATRICULARE|STARE_FIRMA|JUDET|LOCALITATE` ("fără
  sediu": 4 or 5 columns), parts after the first often without a header, the 2017 `.txt` parts quoted; 2018–2020 `^`,
  `DENUMIRE^CUI^COD_INMATRICULARE^EUID^STARE_FIRMA^ADRESA` (seat inside the address text); 2021–2024 `^`, 18 columns with
  `ADR_LOCALITATE`/`ADR_JUDET`, most rows ending with one extra `^`; from 2025-05 `OD_FIRME` + `OD_STARE_FIRMA`. UTF-8
  with BOM, CRLF; bare LFs inside addresses; older parts end without a line break.
- Defects: since 2024 ONRC writes codes as `J2014001572130` and rewrote many older firms' codes so (526,265 of the
  not-removed codes of 2021-12-09 appear so on 2026-12-03, same CUI): both forms are matched as one code (letter, year,
  number, county). Rows with another field count than the header: 1–2 per older snapshot.
- Built: `ro-onrc-closures` 2014–2025 (81,359; 104,437; 105,687; 88,075; 82,178; 100,407; 42,462 (309 days);
  66,358; 81,467 (394 days); 86,567; 90,870 (346 days); 87,577 (387 days)), `ro-onrc-register-stock` 2013–2026
  (1,381,138 → 2,047,419), ratios `ro-onrc-closures-per-1000` and `ro-onrc-closures-per-100-firms` (5.89 in 2014, 7.45
  in 2016, 2.69 in 2020, 4.55 in 2025). Seats on a UAT: 99.37–99.96 % per snapshot.
- Against Eurostat's enterprise deaths (`ro-eurostat-bd-nuts3`, RO): 2014 65,242 / 2015 66,147 / 2016 68,645 / 2017
  68,425 / 2018 76,475 / 2019 85,651 (no 2020 value). ONRC removals of all forms are 1.07–1.58 times those; removals
  of companies only (53,780; 55,714; 66,771; 55,252; 49,525; 45,487) are 0.53–0.97 times. A death is an active
  enterprise that stops (confirmed two years later); a removal is a legal act, often years after activity ended, and
  covers sole traders and firms that never traded.
