# Romanian & European Data Source Inventory

Research from 2026-12-02 on. "Verified" / "checked" = tested against the live service on the date given;
*Assumption* / *Unverified* = not confirmed.

Where things live: each source's licence record, URL and attribution is its `<id>.source.json` (ADR-0060) next to the
module that reads it; builds and source defects are in the module README
(`src/API/LocatrixApi/Locatrix.BusinessLogic/**/README.md`). This note keeps the evidence trail: URLs, licence wording,
commercial use, attribution and verification results. A new source goes at the end under `### <agent> (wave N)`.

## Licence terms used throughout

- **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/; adapter's licence: legalcode §2(a)(5)(B), §3(b)):
  commercial use allowed with attribution.
- **OGL-ROU-1.0** (data.gov.ro id `uk-ogl`, https://data.gov.ro/pages/licence): users may "să copieze, publice,
  distribuie informația; să adapteze informația; să refolosească informația în scop comercial sau necomercial", stating
  the source and not suggesting official status. When a package gives no attribution text, Locatrix uses the C1
  sentence "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0". The page also says "Seturile de
  date publicate anterior sub licența OGL-ROU 1.0 rămân în continuare sub această licență." Full review:
  [06-ins-reuse-request.md](06-ins-reuse-request.md).
- **INS reuse** (https://insse.ro/cms/en/content/re-use-ess-statistics): reuse under Law 109/2007; "the Source of
  information has to be very precise quoted, with reference to the title of the survey and to the year of the
  datasets"; "any distorsion from the original meaning of data is not allowed". Law 179/2022 art. 2 defines reuse as
  commercial or non-commercial. Commercial use set to **allowed** by the owner on 2026-12-02 (an official source says
  the data is public and reusable); INS's written reply awaited (risk R-03, mitigated; 06). Applies to TEMPO and the
  census. Credit: "Source: INS (www.insse.ro), TEMPO-Online" / "…, Population and Housing Census 2021 (RPL2021), final
  results".
- **Licence not stated** (owner rule O16): recorded as such, commercial use "unconfirmed"; credit adds "public
  information, reusable with credit (Law 179/2022)" where the publisher is a public body (INS by phone 2026-12-08, 06).
- CKAN licences are re-read on every build; a changed or unsupported licence fails the step or skips the package
  (`source.licence_unsupported`).

## Summary table

| Source | Access method (verified) | Formats | Geo identifiers | CORS | Licence | MVP? |
|---|---|---|---|---|---|---|
| **Eurostat** dissemination API | REST, JSON-stat 2.0 | JSON-stat, SDMX, TSV | NUTS 0–3 | Yes (`*`) | Reuse incl. commercial, source acknowledged | **Yes** |
| **INS TEMPO-Online** | Undocumented JSON API, `http://statistici.insse.ro:8077/tempo-ins/` | JSON metadata, CSV pivot | County names; SIRUTA in locality labels | **No** (HTTP only) | INS reuse | **Yes** (pipeline) |
| **INS census 2021** (§2.1) | Static file links | XLS/XLSX | UAT names (1.03); SIRUTA in 1.22 | n/a | INS reuse; commercial allowed (owner, 2026-12-02) | **Yes** |
| **data.gov.ro** (CKAN) | Action API v3 | CSV, XLSX, JSON, XML, KMZ, SHP | per dataset | Yes | Mostly CC BY 4.0, older OGL-ROU-1.0 | **Yes** |
| **SIRUTA** (§3.1) | CSV | CSV (UTF-8 BOM, `;`) | SIRUTA, NUTS3, LAU | Yes | CC BY 4.0 | **Yes** |
| **ANOFM** unemployment (§3.2) | Monthly CKAN packages | CSV | County names | Yes | CC BY 4.0; OGL-ROU-1.0 Aug 2018, Jan 2019 – May 2020 | **Yes** |
| **ONRC** register (R, H wave 24) | CKAN packages | CSV ~700 MB | Address text | Yes | CC BY 4.0; OGL-ROU-1.0 to May 2020 | Built wave 24 |
| **HDX COD-AB** (ANCPI) | CKAN / download | GeoJSON, SHP | p-codes + names | n/a | CC BY-IGO (commercial allowed) | **Yes** (counties) |
| **ANCPI UAT** FeatureServer `AUAdministrativeUnitRomania` | REST, paged | GeoJSON | SIRUTA (`nationalCode`) | Yes | CC BY 4.0 | **Yes** (ADR-0011) |
| **School network** (`retea-scolara-<year>`) | CKAN | XLSX | SIRUTA of locality | Yes | CC BY 4.0 | **Yes** |
| **Exam results** (§3.9) | Yearly CKAN packages | XLSX, CSV, ODS; 5–320 MB | SIIIR → SIRUTA | n/a | CC BY 4.0 or OGL-ROU-1.0 per package | **Yes** |
| **Protected areas** (`arii-naturale-protejate-romania`) | CKAN, one GeoPackage | GPKG 75.5 MB, EPSG:4258 | polygons | n/a | CC BY 4.0 | **Yes** (ADR-0013) |
| **Natural risk zones** (IGSU RORISK, `zone-de-risc-natural`) | zipped FileGDB 966 MB | FileGDB v10, EPSG:4258 | polygons, spatial join | n/a | CC BY 4.0 | **Yes**, floods (ADR-0017) |
| **ANM climate** (`climatologie-statii`, odp.meteoromania.ro) | zips per station-year; EDR API | CSV, GeoJSON | WIGOS id, coordinates | n/a | CC BY 4.0 | **Yes** |
| **ANPM air quality D / E1a** | yearly XML | AQD GML (E1a 117–358 MB) | station coordinates | n/a | CC BY 4.0 | **Yes** |
| **Local budgets** (MDLPA, §3.5, R wave 20) | XLSX per year | XLSX 47 sheets | SIRUTA + name | n/a | CC BY 4.0 / OGL-ROU-1.0 / not stated (site) | **Yes** |
| **USGS ComCat** | REST | GeoJSON | coordinates | Yes | U.S. public domain (USGS-authored); ISC-GEM (CC BY-SA 3.0) excluded | **Yes** |
| **Eurostat GISCO** NUTS/LAU | file API | GeoJSON, SHP, … | NUTS, LAU | Yes | **Non-commercial** (EuroGeographics) | Reference only |
| **geoBoundaries** ROU | REST | GeoJSON | names only | Yes | CC BY 4.0 | No |
| **Copernicus Land** | portal | raster, vector | coordinates | n/a | free incl. commercial, attribution | Later |
| **OpenStreetMap** (Geofabrik, §6) | `romania-latest.osm.pbf` (334,556,644 B, 2026-12-02) | PBF | coordinates, tags | n/a | ODbL 1.0 (ADR-0018) | **Yes** |
| **OpenFreeMap** basemap | style URLs | MapLibre JSON | n/a | Yes | free, attribution, "as is" | **Yes** |
| **DRPCIV** vehicles (§3.6) | CKAN CSV + XLS | CSV ~22 MB | county names | n/a | OGL-ROU-1.0 | **Yes** |
| **MS hospitals** (§3.7) | .xls per year | XLS | abbreviated county names | n/a | CC BY 4.0 (2024), OGL-ROU-1.0 (older) | **Yes** |
| **CNAS doctors** (§3.8) | quarterly .xlsx | XLSX | CAS names | n/a | CC BY 4.0 | **Yes** |
| **ANMCS accreditation** (§3.10) | CKAN per December list | XLSX | county names | n/a | CC BY 4.0 (2020–2025), OGL-ROU-1.0 (2018) | **Yes** |
| **CNAS providers** (§3.11) | .xls per contract type | XLS | `CAS-XX` | n/a | CC BY 4.0 | **Yes** |

## 1. Eurostat — statistics API

- Endpoint: `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/{datasetCode}?format=JSON&lang=EN&...`
  → JSON-stat 2.0. `geoLevel=nuts3` returns 42 Romanian NUTS 3 regions (RO111 … RO424; RO321 București and RO322 Ilfov
  separate, NUTS 2024). CORS `*`. Docs: https://ec.europa.eu/eurostat/web/user-guides/data-browser/api-data-access/api-introduction
- Verified 2026-12-02: `demo_r_pjanaggr3` (2014–2025), `nama_10r_3gdp` (`EUR_HAB`, 2018–2024); `lfst_r_lfu3rt` is NUTS 2 only.
- Regional tables built (ADR-0035, kind `eurostat-regional`, specs in `Countries/RO/Specs/`, codes checked 2026-12-04,
  every year from the start): `nama_10r_3gva`, `nama_10r_3empers`, `demo_r_gind3`, `demo_r_pjanind3`, `demo_r_find3`
  (NUTS 3); `demo_r_mlifexp`, `demo_r_minfind`, `edat_lfse_04`, `edat_lfse_16`, `edat_lfse_22`, `lfst_r_lfu3rt`,
  `lfst_r_lfe2emprt`, `ilc_li41`, `ilc_peps11n`, `rd_e_gerdreg`, `nama_10r_2hhinc` (NUTS 2). `demo_r_d3dens` not added
  (`ro-population-density` covers it). Status codes combining a break with another flag (`be`, `bu`) count as breaks.
- Independent check 2026-12-04 (curl, own JSON-stat reader), all equal to the published values: life expectancy 2023
  RO11 76.5, RO32 77.6; GVA 2022 RO111 5,893.31 and RO321 67,667.05 million EUR; poverty risk 2023 RO11 14.7 %, RO32
  2.1 %; population 1 Jan 2024 RO32 2,305,447 = RO321 + RO322, RO11 2,539,784 = its six counties.
- **Licence** (https://ec.europa.eu/eurostat/help/copyright-notice, re-read 2026-12-04 and 2026-12-09; Commission
  Decision of 12 December 2011): *"Reuse of statistical data, metadata, publications, and other dissemination tools
  published on this website for commercial or non-commercial purposes is authorised provided the source is
  acknowledged."* Except data of other sources. Attribution "Source: Eurostat" + dataset code.

## 2. INS TEMPO-Online (statistici.insse.ro)

- UI https://statistici.insse.ro/tempoins/. **No documented API**; the JSON service behind it (verified):
  - `GET http://statistici.insse.ro:8077/tempo-ins/matrix/matrices?lang=ro` → catalogue (1,939 matrices, 2026-12-04).
  - `GET …/tempo-ins/matrix/{code}` → dimensions, options (`nomItemId`, `parentId`), `ultimaActualizare`, methodology.
  - `POST …/tempo-ins/pivot` with `{"language":"ro","encQuery":"<opt ids; ':' between dims, ',' within>","matCode":…,"matMaxDim":…,"matUMSpec":0,"matRegJ":0}`
    → comma-separated text.
- Locality options read `"<SIRUTA> <NAME>"` (e.g. `1017 MUNICIPIUL ALBA IULIA`), `parentId` = county option → direct
  SIRUTA join. Each county has a `TOTAL` locality option.
- HTTP only (HTTPS on 8077 fails), **no CORS** → build time only. Undocumented: the connector validates shape and fails
  loudly. Third-party clients (not official): R `rTempo`, a QGIS plugin, https://ins.gov2.ro/llms.txt.
- Licence: INS reuse (above). INS also lists TEMPO on data.gov.ro (`baza-de-date-statistice-tempo`, CC BY 4.0,
  verified 2026-12-02). Printed INS publications carry "reproduction forbidden without consent".
- Pivot behaviour (the Tempo README has the rules): zeros left out (verified: no row is 0; county `TOTAL` = Σ localities
  returned); commas inside labels written as spaces; outages (no data 00:27–~08:00 EET 2026-12-03, empty HTTP 200 after
  60 s, occasional HTTP 500 that a retry fixes). The INS quality reports linked from the metadata (GOS, SAN PDFs under
  insse.ro/cms/files/Rapoarte de calitate/) answer 403 to scripts (2026-12-03); INS servers want a browser-like User-Agent.
- Module: [Ins/Tempo](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/Tempo/README.md) and
  its defect rules; matrices are spec files of kind `tempo-locality` / `tempo-county`.

**Matrices verified and built** (metadata `/matrix/<code>` read on the date given; every year TEMPO has):
- 2026-12-02: `POP107D` (population by domicile, 1 Jan, from 1992), `LOC104B`, `TUR104E`/`TUR105E` (1,549 localities:
  only those with ≥ 5 bed places), `SCL103D`, `LOC101B`, `POP201D`/`POP206D` (by domicile; `POP201K`/`POP206J` are the
  usual-residence variants, 2012+), `SAN104B` (no Total option: public + mixed + private summed; 3,178 localities).
- 2026-12-03: `GOS106B` water network, `GOS110A` sewer (km, INS survey 5601), `SAN101B` (36 unit types; 1990–1994 only
  by county in SAN101A), `SAN102C` (17 bed types). Every county TOTAL = Σ localities for every category and year.
- 2026-12-04: `AGR101B` land fund (1990–2014, frozen until ANCPI finishes the cadastre; national 23,839,071 ha every
  year, no break flagged), POP107D by age and sex, wave 9 set: `GOS108A`, `GOS107A`, `GOS116A`, `GOS118A`, `GOS109A`,
  `GOS104A`/`GOS105A`, `GOS103A`/`GOS102A` (towns only), `POP307A`/`POP308A`, `POP309E`/`POP310E`, `POP304B`/`POP305B`,
  `POP210D`/`POP212B`, `POP208C`, `FOM104D` (1991–2024; 1990 county only), `LOC103B`.
- Facts found (not in the Tempo README): 2025 tourism rows of Alba and Tulcea do not add to their totals (INS: offices may
  revise the last year's localities without the totals). `70049 CERNELE` (Dolj, now a village of Craiova, 70058) and
  `167589 GORANU` (Vâlcea) are still listed with pre-2015 values: left out, reported. `61069 BANEASA` (Constanța) has
  GOS102A–105A rows until 2018 but is a commune: no value after. GOS109A lists a 1993-only "Mun. Bucuresti -incl. SAI"
  outside the national total (reported). GOS107A capacity follows where plants stand (Cluj-Napoca 0 from 2014): no
  per-inhabitant capacity. GOS108A falls 995 → 744 million m³ from 2014 to 2015, no reason given. POP307A/308A include
  international migration (2022: arrivals − departures = immigrants − emigrants = 6,401). LOC101B/LOC103B 2019–2020
  public/private rows of Botoșani, Ilfov, Maramureș, Vaslui, Brăila, Satu Mare have negative locality values (e.g. Iana
  −1, 2019): those zeros not written. LOC103B 1990–1994 national totals differ slightly from county sums (thousand m²
  conversion). LOC101B census breaks read from the data: 8,006,349 → 7,659,003 (1990→1991), 7,907,520 → 8,107,114
  (2000→2001), 8,427,941 → 8,722,398 (2010→2011), 9,156,311 → 9,930,134 (2020→2021) against +20,000–70,000 a year
  otherwise; INS names only 2021. AGR101B vs `ro-uat-area` (2014): country +0.0013 %, counties median 0.08 % (max
  0.86 %), UATs median 0.46 %, 828 of 3,181 > 2 %.
- Not built: `GOS111A` (stopped 2004), `LOC108B` then (built wave 14), `SOM101E` then (built wave 15).
- Hand checks against direct pivot queries (all equal): water km Alba Iulia 1990/2015/2024 = 125.7 / 265.3 / 304,
  Cluj-Napoca 400.5 / 584 / 694.5; sewer Alba Iulia 79.8 / 205.7 / 215.2; hospitals Cluj-Napoca 1995/2015/2024 = 10 / 30
  / 28; beds Alba Iulia 1,321 / 758 / 764. POP107D: Alba Iulia 1992 = 72,432; Cluj-Napoca 1992/2005/2026 = 311,674 /
  313,904 / 324,860; Romania 23,143,860 / 22,648,514 / 21,646,220. SCL103D: Alba Iulia kindergarten / pre-university
  1999 = 2,069 / 15,333. AGR101B: Alba Iulia 10,365 ha, Cluj-Napoca 17,953 (2014), Alba 624,157. Age groups: 600 values
  checked (Alba Iulia, Ciugud, Ceru-Băcăinți, Cluj-Napoca, Alba, Romania; 1992/2005/2021/2026); Romania 2026 0–14 =
  2,983,558, 15–64 = 14,586,073, 65+ = 4,076,589, men 10,554,731, women 11,091,489. Groups + sexes equal
  `ro-population-uat` in 109,820 of 109,820 geo-years.

### 2.1 Census 2021 (RPL2021) final results (verified 2026-12-02, built)
- Page https://www.recensamantromania.ro/rezultate-rpl-2021/rezultate-definitive/ — about 180 XLS/XLSX tables, May 2023 –
  March 2026. Reference moment 1 December 2021. **Not in TEMPO** (no census matrix among the 1,939) and **not on
  data.gov.ro** (searches "recensamant", "census", "RPL2021", 2026-12-02).
- UAT tables: 1.03.2 age bands (`Tabel-1.03_1.3.1-si-1.03.2.xls`, 769,536 B); 1.05 domicile; 1.06 birthplace; 1.22 by
  sex with **SIRUTA codes** (`Tabel-1.22.xlsx`, 810,548 B; used to check name matching); 2.02–2.04 ethnicity, mother
  tongue, religion; 5.29/5.30 activity, employment; 7.12 buildings and dwellings (`RPL2021_Tabel-7.12.xlsx`, 253,259 B).
  Households (6.x) and education (3.x) only to county.
- **Licence**: the site states none (home page and footer: personal-data and cookie notices only). Tables carry "Sursa:
  INS, Recensământul populației și locuințelor din anul 2021, date definitive". INS reuse terms apply; the owner
  extended the TEMPO commercial-use decision to the census on 2026-12-02 (source `ins-census-2021`). Attribution:
  "Source: INS (www.insse.ro), Population and Housing Census 2021 (RPL2021), final results". .xls read with
  ExcelDataReader (https://www.nuget.org/packages/ExcelDataReader/3.9.0, MIT).
- Layout and defects: module [Ins/Census](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/Census/README.md).
  Old spellings: ÂNTREGALDE, RÂMETEA, ABRAMUȚ (renamed Petreu, bill https://senat.ro/legis/PDF/2022/22L684FS.pdf,
  enactment not checked), `RÂȘCA` (Cluj, SIRUTA Rișca 59238). Table 1.06 lacks the letter I after Ț in 65 names
  ("MUNICIPIUL GALAȚ"): matched with the I restored only when one UAT of the county fits.
- Built tables and checks: 1.03 (every county row = Σ UATs, bands = totals); 7.12 (all 3,181 UATs; county = Σ UATs,
  ROMÂNIA = Σ counties, sectors = Bucharest, 10 columns; the 43 county/national rows equal table 7.1,
  `RPL2021_Tabel-7.1.xlsx`); 5.29 (`Tabel_5.29.xlsx`, 388,394 B; 332 confidential) and 1.06
  (`1.06_1.06.1-si-1.06.2.xls`, 516,096 B; 173 confidential): independent check 2026-12-04 for Alba Iulia, Ciugud,
  Cluj-Napoca, Alba, Cluj, Romania, all columns equal (Romania active 8,185,019, unemployed 495,848, born abroad
  386,491; Cluj-Napoca born in the place 140,188 of 286,598). 2.02–2.04 and 7.8: C (wave 15), B (wave 17).

### 2.2 Census 2021 population grid, 1 km (Eurostat GISCO; verified 2026-12-03, built)
- INS's 13 census variables per 1 km² cell (EPSG:3035), Reg. (EU) 2018/1799. CC BY 4.0, © European Union; INS's INSPIRE
  metadata: "No conditions apply to access and use" (05 §4.4).
- `census/2021/Eurostat_Census-GRID_2021_V3.zip` (566 MB, 2026-06-19) adds both countries in 1,287 border cells; read the
  per-country `census/2021/INSPIRE/Data/RO_PD_3035_CSV.zip` (13 MB, 240,178 cells): T sums to 19,053,815 = census
  total; population identical to V3's Romania file (V3 corrected 127 edge cells' land surface). No -8888/-9999 values;
  71,167 inhabited cells. Built: `ro-population-grid-uat`, layer `ro-population-grid` (ADR-0022).

## 3. data.gov.ro (national open data portal)

- CKAN Action API (`package_search`, `package_show`, `license_list`), 5,275 datasets (2026-12-02); CORS `*` on API and
  downloads. Licences: `CC-BY-4.0` dominant, `uk-ogl` shown as OGL-ROU-1.0; `notspecified` packages excluded until clarified.
- Quality varies by publisher (irregular names, headers, encodings): each dataset gets its own parser and checks.

### 3.1 SIRUTA (INS)
- Packages `siruta-2023`, `siruta-2024`, `siruta-2025`, `siruta_s1-2026` (modified 2026-08-11), CC BY 4.0.
  `siruta_s1_2026.csv`: UTF-8 BOM, `;`, CRLF, 16,978 rows, columns `SIRUTA;DENLOC;CODP;JUD;SIRSUP;TIP;NIV;MED;REGIUNE;FSJ;NUTS;LAU`.
  NUTS3 and LAU (`RO_1017`) per UAT: the SIRUTA ↔ NUTS/LAU crosswalk ([02-geography.md](02-geography.md)). Twice
  yearly (*Assumption* from file names).

### 3.2 ANOFM — registered unemployment
- Organisation `agentia-nationala-pentru-ocuparea-fortei-de-munca` (196 packages), monthly "Șomajul înregistrat – {lună}
  {an}" 2019–2026; 4 CSVs each (rate, residence area, age, education). Lag ~1–2 months.
- **Licence per package** (`package_search?fq=organization:…&rows=1000`, 2026-12-02): CC BY 4.0 from June 2020 (`anofm`);
  OGL-ROU-1.0 for 17 packages (`anofm-ogl`, C1 sentence): `somajul-inregistrat` (Aug–Dec 2018, only August used) and
  Jan 2019 – May 2020 (no August 2019 package). Commercial use allowed under both.
- Defects (verified in the raw files; module [Anofm](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anofm/README.md)):
  county names, not codes (`CARA?-SEVERIN`, `MUN. BUC.`, `BISTRITA NASAUD`, `SATU M.`, trailing spaces); `;` with RO
  numbers (`5.942`, `3,90`) or `,` with English numbers (`"5,320"`, `3.37`); irregular package names
  (`…-dcembrie-2021`, `…-sepembrie-2019`, `…-mai2020`) and missing months (e.g. `ianuarie-2025`, `mai-2025`): found by
  search, gaps reported; May 2019 carries a residence-area file instead of the rate; 2019-02 – 2019-11 repeat the
  national rate on every county row (counts correct): rejected and reported.

### 3.3 ONRC — trade register
- Built in wave 24: see R (wave 24) and H (wave 24). Personal data (legal representatives) never downloaded (Research 13).

### 3.4 Other data.gov.ro datasets checked
- INS monthly accommodation statistics (2019–2021 packages); hydrography (ANAR, built: L (ANAR)). Census 2021 is not
  on data.gov.ro (§2.1).

### 3.5 MDLPA — local budget execution per UAT and county council, 1999–2014 and 2024 (verified 2026-12-03, built)
- Package `politici-fiscale-si-bugetare-locale` (organisation `mdrap`), **CC BY 4.0** (`package_show` 2026-12-03): "Situația
  veniturilor și cheltuielilor - 2024.xlsx" (3,092,885 B, 2026-04-03; same SHA-256 as package
  `situatia-veniturilor-si-cheltuielilor-2024`). 1999–2014: package `situatia-venituri-si-cheltuieli-uat-uri-1999-2014`
  (`uk-ogl`, **OGL-ROU-1.0**, accepted 2026-12-03, source `mdlpa-local-budgets-ogl`; 16 .xls, modified 2017-07-07).
  2015–2023 are not on data.gov.ro (searched 2026-12-03 and 2026-12-06); they come from the Ministry's site: R (wave 20).
- Content: Annex 24, "Situația privind execuția veniturilor și cheltuielilor bugetelor locale pe unități
  administrativ-teritoriale", lei executed. Sheets `total TARA`, `total COMUNE`, `total ORASE`, `total MUNICIPII`,
  `total CJ` and `1`…`42` (one per county, Bucharest = 42). County sheet rows TOTAL JUDEŢ (A+B+C+D), A county council,
  B municipalities, C towns, D communes; each UAT row has **Cod SIRUTA** and 50 numbered columns (1 revenue, 2 own revenue
  49.90, 22 expenditure, 23–37 economic titles incl. 56/58 EU and 60/61 PNRR, 38–50 chapters).
- Arithmetic (all 3,187 UAT rows): revenue = col 2 + cols 8–14 + 16–21 (col 15 is within own revenue; the heading's
  "(col.2+5+...+14)" does not fit); expenditure = Σ titles = Σ chapters; TOTAL = A+B+C+D; summary rows = county sheets.
  SIRUTA matched all 3,181 UATs (Bucharest = general budget + 6 sectors).
- Own revenue: Law 273/2006 art. 5(1)(a) (https://legislatie.just.ro/Public/DetaliiDocument/269485): "venituri proprii,
  formate din: impozite, taxe, contribuții, alte vărsăminte, alte venituri și cote defalcate din impozitul pe venit".
- 1999–2014: 11 table layouts; old classification to 2005, Ordinul MFP 1954/2005 from 2006; 1999–2004 "milioane lei"
  (×100, Law 348/2004); 1999–2008 rows without SIRUTA (matched by name). Columns without a clear 2024 equivalent get
  their own line ids (ADR-0021).
- "total CJ" includes Bucharest's general budget in 2000–2007 and 2009 (difference = sheet 42 row A exactly; 2003 sheet
  titled "TOTAL CONSILII JUDEŢENE ŞI CONSILIUL GENERAL AL MUNICIPIULUI BUCUREŞTI") and differs in 2008: the national
  council value is Σ 41 councils, computed by Locatrix (`derivedLevels: ["country"]`; none where one lacks a line:
  2008 Vrancea, 2014 Harghita).
- Defects (build report): 2024 county sheets 2–42 label columns 1/2 with codes 49.90/48.02; Botoșani lists 15 communes
  twice; Suceava 6 unnamed SIRUTA codes; Bacău 3 unnamed negative lines. 1999–2014: amounts as Excel dates, text in
  amount cells ("EROARE ART/CAP"), wrong period lines, many section-row labels, shifted SIRUTA codes (Ilfov 2012–2013,
  Covasna 2009–2013), identity breaks, legacy-font letters (Arad 2001). Renames cited per law in `LocalBudgetRenames`
  (legislatie.just.ro, checked 2026-12-03; 88 rows matched); no act found for Izverna, Fierbinți, Teliuc, Lăpugiu,
  Vânători, Dărăști (left unmatched). Builds and later defects: module
  [Mdlpa/LocalBudgets](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mdlpa/LocalBudgets/README.md).
- What local budgets pay for education is **not verified**: national spending per pupil 62 lei (2000), 1,596 (2005),
  4,037 (2014), 4,053 (2024), nominal, so the scope changed; descriptions say "local-budget spending only".

### 3.6 DRPCIV — registered vehicle fleet (verified 2026-12-03, built)
- Package `parc-auto-romania`, organisation `directia-permise-inmatriculari`, **OGL-ROU-1.0** (metadata 2026-01-15);
  C1 attribution (source `drpciv-vehicles`). Fleet on 31 December, updated by 31 March. 37 resources: CSV pairs
  2015–2025 (fleet; fleet with fuel), XLS/XLSX 2012–2023, 2012–2014 CSVs behind `http://data.gov.ro/storage/f/…` (301 →
  https).
- Passenger cars = national category `AUTOTURISM` (8,771,216 in 2025; EU M1 alone 8,402,251). `HIBRID 01`–`06` are not
  explained: published together as hybrid. No "unknown" county: national = Σ counties.
- Independent Python `csv` check, 2025: national 11,222,292 vehicles, 8,771,216 cars, 61,453 electric, 379,677 hybrid;
  Alba 209,570 / 156,236 / 690 / 2,745; Bucharest 1,691,056 / 1,347,535 / 22,652 / 170,219; 2012 national 5,710,773 /
  4,485,148. Workbook car counts equal the CSV's 2012–2019, slightly higher from 2020 (EU M1/M1G; RO 2020 7,274,728 vs
  7,273,033). Fuel file's cars differ by 1 in Cluj 2015 and Cluj, Vrancea 2016 (reported).
- Direction (owner 2026-12-03, ADR-0015): `electric_car_share` higher-is-better against Regulation (EU) 2023/851
  (https://eur-lex.europa.eu/eli/reg/2023/851/oj). Defects: module
  [Drpciv](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Drpciv/README.md).

### 3.7 Ministry of Health — hospitals and beds (verified 2026-12-03, built)
- `spitale-unitati-paturi` (organisation `ms`, **CC BY 4.0**): "SPITALE (UNITĂŢI- PATURI) la 31.XII.2024.xls" (48 KB):
  units and beds by owner (Ministry of Health, local administration, Romanian Academy); owners add to totals (329 = 53 +
  275 + 1; 116,828 beds): **private and other ministries' hospitals are not in the table**. Its population helper
  column = Eurostat resident population 1 Jan 2024 (19,067,576); Locatrix reproduces all 42 "la %o loc." values.
- Older, **OGL-ROU-1.0** (`ms-hospitals-ogl`): 31.XII.2014 table; `lista-unitatilor-cu-paturi-publice` (2015, 2018;
  "TELEROMAN"); 2016 one file per county (beds only; dated 2016 by title though notes say 2015; first "TOTAL JUDEŢ" row
  includes railway and defence hospitals, the last is read); `resurse-unitatipaturi` yearbook tables 103–110 (1970,
  1980, 1989, 1990, 1995–2014). Hospitals / beds: 329 / 330 / 331 / 329 and 117,053 / 116,885 / 116,549 / 116,828 in
  2014 / 2015 / 2018 / 2024; 2016 national 116,823 (independent script). No county file for 2017, 2019–2023 from MS
  (2020–2022 from INSP, §3.12).
- Signs: no legend in the files; INS's yearbook legend applies ("- = nu este cazul", "... = lipsă date"), checked in
  https://insse.ro/cms/sites/default/files/field/publicatii/asr_2018_engleza.pdf p. 15 and
  …/asr_2015_serii_de_timp_en.pdf p. 17: never a value, never 0. Spot checks: Bucharest beds 22,457 (1970), 19,862
  (2014). Module [Ms](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ms/README.md).

### 3.8 CNAS — outpatient specialist doctors per health insurance house (verified 2026-12-03, built)
- `date-statistice-cnas` (organisation `casa-nationala-de-asigurari-de-sanatate`, **CC BY 4.0**, 113 resources). Doctors
  per CAS: 2021 Q1, Q2, Q4; 2022 Q1 – 2024 Q2; 2024 Q4 – 2026 Q2 (no 2021 Q3, 2024 Q3). AOPSNAJ (defence, public order,
  security, judiciary house) is national only (1,607 of 27,010 on 30.06.2026).
- Checks (independent, Python standard library): 30.06.2026 Alba 224 / 197 / 421, Bucharest 2,744 / 2,062 / 4,806,
  national 27,010; family doctors Alba 2026-Q2 171 (mean 130,572.34 lei), national 9,251 = TOTAL row; outpatient income
  2026-Q2 7 h Bucharest 2,134 doctors, 107,680.88 lei, national 9,487 (one 0.01 rounding difference, Teleorman);
  Alba 2025-Q4 172 family doctors / 325,260 residents = 5.29 per 10,000.
- Income tables have 49 classes (family doctors) with mean 0 or outside min–max (e.g. Olt 2021-Q2): the mean is dropped.
- No direction for family doctors per person: HG 400/2014 annex 2, art. 1 (8)–(9)
  (https://legeaz.net/monitorul-oficial-366-2014/hg-400-2014-aprobarea/anexa-2, 2026-12-03) sets an "optimal" list of
  1,800 persons (max 2,200) for planning: a target size, not a better side. Module
  [Cnas](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cnas/README.md).

### 3.9 National exam results (Ministry of Education) (verified 2026-12-03, built)
- Packages of `ministerul-educatiei` (`package_search` evaluare / bacalaureat), licence per package: **CC BY 4.0**
  (`edu-exam-results`) for EN 2018, 2020–2026 and `evaluare-2014`, Bac session 1 2018, 2020–2026, session 2 2018–2025;
  **OGL-ROU-1.0** (`edu-exam-results-ogl`) for EN 2014–2017, 2019, Bac 2014–2017, 2019 and session 2 2014–2017. None
  before 2014. EN 2014 read from `evaluare-2014` (the OGL package links only to date.edu.ro, which did not answer).
- One pseudonymised row per candidate. Checked on every record: EN `MEDIA` = mean of final grades truncated to 2
  decimals (2015–2026); every Bac "Promovat" has an average ≥ 6. Ministry definitions: EN "prezenți" sat every test;
  Bac pass rate "se calculează din totalul candidaților prezenți, incluzând … candidații eliminați".
- SIIIR prefix = SIRUTA county code `JUD` (observed): 239,786 network entries and 222,606 entries with a county column,
  0 exceptions. Placement in a UAT: EN 100 % (2015–2026), Bac 99.74–100 %.
- **Bac session 2 of 2015 not published**: the `SCOALA` internal numbers map to SIIIR through session 1 candidate codes
  but not one-to-one (1,449 of 1,489 numbers one-to-one; 30 unlinked; 3 linked to two SIIIR codes; 5 codes reached from
  two numbers). Its national totals match the Ministry: 55,126 enrolled, 44,770 present, 11,494 passed, 154 eliminated
  (press kit https://www.edu.ro/sites/default/files/25_08_2023_Dosar_presa_rezultate_Bacalaureat_2023_sesiune_august_IC.pdf.pdf).
- Session 2 is separate indicators: 30–38 % of its candidates have no session 1 record.
- **Against the Ministry** (after appeals): EN 2026 148,268 / 143,251 / 113,316 (79.1 %; edu.ro/node/8672, node/8682);
  EN 2024 160,467 / 152,903 / 113,911 (74.5 %); EN 2022 82.4 %; EN 2020 172,543 / 160,663 / 122,358 (Ministry
  122,357, 76.20 %, edu.ro/node/4424); Bac 2026 76.9 % (97,019 of 126,173; press release 97,020); Bac 2025 76.5 %;
  2024 78.2 %; Bac 2018 136,864 / 123,620 / 86,163, 69.7 % (Ministry 136,866 / 123,619 / 86,162, edu.ro/node/1820);
  Bac 2014–2017 60.65 / 67.82 / 68.14 / 72.87 % (Ministry 60.6 / 67.8 / 68.1 / 72.9). EN 2014 file: 160,188 with an
  average, 71.0 % (Ministry 159,953 present, 70.8 % before appeals). Files exported after the press releases;
  differences of a few candidates left as published.
- Privacy: totals only, < 10 candidates withheld, secondary suppression (ADR-0020). Module
  [Edu](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Edu/README.md).

### 3.10 ANMCS — hospital accreditation (verified 2026-12-04, built)
- Organisation `autoritatea-nationala-de-managament-al-calitatii-in-sanatate`, 7 packages: `acreditarea-unitatilor-sanitare`
  (Dec 2018, **OGL-ROU-1.0**, `anmcs-accreditation-ogl`) and `…-2020` – `…-2025` (**CC BY 4.0**, `anmcs-accreditation`).
  No 2019. XLSX read (CSV encoding broken; 2018 and 2023 JSON invalid). No category I anywhere. 2018–2022: 667 / 733 /
  762 / 676 hospitals with cycle I/II status (2018 a bare "V" 22 times; "Retras"/"Desființat" 3 rows; 2022 numbering
  skips 420, 676). 2023–2025: 399 / 563 / 593 rows, county names in many spellings ("CARȘ-SEVERIN", "SATU-MARE");
  two names repeat within a county (2023 Cardio Med, Mureș; 2024 Centrul Medical Sfânta Maria, Timiș): counted as
  listed, reported. E-mails and sites never read. UAT level not built
  (addresses match a unique UAT for only 41–65 % of 2018–2022 rows; 2023–2025 have none). RO 2025 accredited share
  (II–IV ÷ II–VI) 91.7 %. Module [Anmcs](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anmcs/README.md).

### 3.11 CNAS — providers under contract with the health insurance houses (verified 2026-12-04, built)
- `lista-furnizori` (31.03.2024, 31.03.2026) and `denumire-furnizori-de-servicii-medicale-pe-specialitati-si-judete`
  (31.03.2025; 20 undated lists of 2022–2023 not used), **CC BY 4.0** (`cnas-providers`). 12 contract types; providers
  = distinct fiscal codes; names never read. The 2024 "Recuperare sanatorii" list (552) is outpatient rehabilitation
  (542 in 2025's RECA list). Module: [Cnas](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cnas/README.md).

### 3.12 INSP — hospital units and beds (checked 2026-12-04; hospital table built)
- `unitati-cu-paturi` (INSP, **CC BY 4.0**, source `insp-hospitals`): "Spitale (unitati-paturi) 2020-2022" adds 2020–2022
  to `ro-ms-hospital-beds-county`; same scope as §3.7 (owner columns add up in all 43 rows: no break). Independent check
  2021: Alba 9 / 2,049, national 330 / 116,598; beds per 1,000 RO 6.07 = the table's column. Other tables (specialties,
  unit counts overlapping TEMPO SAN101B) not built. CNSISP has no separate open download.

## 4. Administrative boundaries

| Source | Levels | Identifiers | Licence | Notes |
|---|---|---|---|---|
| HDX `cod-ab-rou` (ANCPI, OCHA) https://data.humdata.org/dataset/cod-ab-rou | adm0, adm1 (8 regions), adm2 (42 counties) | p-codes, names | CC BY-IGO | valid 2022-04-27, reviewed 2024-12-18 |
| ANCPI via data.gov.ro `unitati-administrativ-teritoriale-27-07-2020` | counties, UAT | *Unverified* | CC BY 4.0 | KMZ 26 / 174 MB |
| ANCPI INSPIRE Administrative Units (geoportal.ancpi.ro, ATOM) | UAT | INSPIRE ids | CC BY 4.0 per metadata | *download not tested* |
| ANCPI FeatureServer `AUAdministrativeUnitRomania` layer 1 (used, ADR-0011) | UAT (3,186 incl. 6 sectors) | SIRUTA (`nationalCode`) | CC BY 4.0 | verified 2026-12-02; 05-gods-eye.md §4.1 |
| GISCO NUTS 2024 / LAU 2011–2024 (https://gisco-services.ec.europa.eu/distribution/v2/) | NUTS 0–3, LAU | NUTS_ID, LAU_ID | **Non-commercial** ("the data will not be used for commercial purposes"; © EuroGeographics; https://ec.europa.eu/eurostat/web/gisco/geodata/statistical-units) | reference/QA only |
| geoBoundaries ROU ADM2 (https://www.geoboundaries.org/api/current/gbOpen/ROU/ALL/) | 3,235 units | names only | CC BY 4.0 | no SIRUTA |

- Development regions (`boundaries-nuts2`, ADR-0035): union of each region's HDX counties (NUTS 2024, `NUTS_AT_2024.csv`).
  HDX rings of Argeș, Vâlcea, Cluj and Alba self-intersect at a point: Nord-Vest, Centru, Sud-Muntenia joined with
  `GeometryFixer` (info). Region areas = Σ counties (independent shoelace script, 2026-12-04).
- UAT area (`ro-uat-area`): ANCPI polygons in EPSG:3035, period = `editingInfo.dataLastEditDate` (2026-11-18). Σ 3,181
  UATs = 238,393.88 km², +0.001 % against INS's 2014 land fund (23,839,071 ha); counties median 0.06 % (Ilfov −0.86 %);
  UATs differ more (INS's land fund is frozen at 2014). Independent recomputation (GRS 1980 authalic sphere) matched
  every UAT within 0.012 %.
- Conclusion: ANCPI-derived boundaries (HDX for counties, the ANCPI service for UATs) are the only verified option
  compatible with commercial use (ADR-0004).

## 5. Copernicus Land Monitoring Service
- https://land.copernicus.eu/en/data-policy: free for all users, **commercial use permitted**, the source must be stated.
  CORINE, Urban Atlas, imperviousness. Not built.

## 6. OpenStreetMap
- ODbL 1.0: commercial use allowed, attribution, share-alike for publicly used derivative databases; produced works may
  use other licences (https://osmfoundation.org/wiki/Licence_and_Legal_FAQ,
  https://wiki.openstreetmap.org/wiki/Open_Data_License/Use_Cases). Layers published as separate ODbL artifacts (ADR-0018).
- Geofabrik Romania extract (https://download.geofabrik.de/europe/romania.html): "no user names, user IDs and changeset
  IDs" (checked 2026-12-02). Tags counted (`osm-count` specs, ADR-0036) and distances: module
  [Sources/Osm](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Osm/README.md).
- Basemap **OpenFreeMap** (https://openfreemap.org, ToS https://openfreemap.org/tos/): no key, CORS `*`, attribution
  mandatory (MapLibre shows it), "as is", no SLA; self-hosted PMTiles planned for production (risk R-06).

## Later sources (waves 14–24)

Per agent heading. Unless said otherwise, the licence was read from CKAN `package_show` on the date given.

### M (INS TEMPO per UAT, wave 14)
No new source (`ins-tempo`). Built 2026-12-04 (`tempo-locality`): LOC108B permits (2002–2025), ART107A, ART113A,
TUR101C/TUR102C (1990–2026), SCL105B, SCL108B, SCL110B, SCL111B, SCL112B, GOS112B. SCL106B, SCL107B, SCL109B have no
locality dimension (later D1, D6).

### N (TEMPO county matrices)
No new source; kind `tempo-county`, checked 2026-12-04: TRN104F road accidents (light ones only from 2005, break),
TAN0131 IGSU interventions (Bucharest + Ilfov together → RO32), POP206C deaths by cause (1994+, ICD-9 before), PNS101D
pensioners, PNS102D average pension (2005+, old lei before), AGR301A forest fund, AGR306A timber harvested. Rules in
the Ins/Tempo README.

### P (NASA FIRMS)
- `nasa-firms`, checked 2026-12-04: `https://firms.modaps.eosdis.nasa.gov/data/country/viirs-snpp/<year>/viirs-snpp_<year>_Romania.csv`
  (2012–2025) and `…/data/country/modis/<year>/modis_<year>_Romania.csv` (2000–2025; 2000 starts 2000-11-01, layer from
  2001). Not a documented API. Kept: `type` 0, confidence not low (VIIRS `n`/`h`, MODIS ≥ 30): VIIRS 173,363 of 202,091,
  MODIS 106,077 of 112,112.
- Licence (https://www.earthdata.nasa.gov/engage/open-data-services-software-policies/data-use-guidance, quoted via
  Research 07; the site answers 403 to scripts): "data provided from a NASA-led mission are licensed as Creative
  Commons Zero (CC0)… data users are very strongly urged to cite the data". Commercial use allowed. Attribution: "We
  acknowledge the use of data and/or imagery from NASA's Fire Information for Resource Management System (FIRMS)
  (https://earthdata.nasa.gov/firms), part of NASA's Earth Science Data and Information System (ESDIS)." Called "fire
  detections", never "fires" (includes agricultural burning). Module
  [Sources/NasaFirms](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/NasaFirms/README.md).

### R (ANCPI cadastre)
- `ancpi-cadastre` / `ancpi-cadastre-ogl`, checked 2026-12-04: https://data.gov.ro/organization/ancpi,
  `package_search?q=volumul&fq=organization:ancpi` → 14 packages `volumul-datelor-imobilelor-gestionate-la-nivel-…`, 72
  monthly files (CSV 2016-02 – 2020-09, XLSX 2022-02 on). Last file `20240201_volum_date_sgg_e3.xlsx` (titled "Ianuarie
  2024"; metadata 2024-02-21).
- Licence: 2019 on CC BY 4.0 (`license_url` and page JSON-LD); 2016–2018 OGL-ROU-1.0. Attribution "Source: ANCPI, via
  data.gov.ro (CC BY 4.0)" or the C1 sentence. Defects: module
  [Ancpi](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ancpi/README.md) (also: Oradea has an
  extra extravilan row under ARAD; Sector 6 no extravilan from 2018-10; UAT area column changes 698 times).

### H (heritage)
Checked 2026-12-04; all three allow commercial use.
- **Wikidata P1770** (Romanian LMI code; `wikidata`): SPARQL `https://query.wikidata.org/sparql`. https://www.wikidata.org/wiki/Wikidata:Licensing:
  "All structured data from the main, Property, Lexeme, and EntitySchema namespaces is available under the Creative
  Commons CC0 License". 30,247 items with a code, 7,073 with coordinates. Correction to Research 07: P1587 is the
  *Slovene* register.
- **INP Ghidul muzeelor** (`inp-museums`, https://data.gov.ro/dataset/ghidul-muzeelor-din-romania, OGL-ROU-1.0): EDM XML,
  1,117 records, no SIRUTA.
- **INP Lăcașe de cult** (`inp-worship`, https://data.gov.ro/dataset/lacase-de-cult, OGL-ROU-1.0): CSV 2014-02-20, 18,429
  rows, SIRUTA on 17,071.

### E (small sources)
Checked 2026-12-04, CC BY 4.0 ("LICENȚĂ: Creative Commons Attribution 4.0" on the pages).
- **Teachers by grade and county** (`edu-teachers`): `numarul-de-cadre-didactice-per-grad-cu-contracte-de-munca-active-la-18-08-2021`,
  `cadre_didactice_24-25`, `numar-cadre-didactice-preuniversitar-per-grad-didactic-in-anul-scolar-2025-2026`. County
  letters only. Not found: 2021-2022 to 2023-2024.
- **PNRR EV chargers** (`pnrr-ev-chargers`, MDLPA): https://data.gov.ro/dataset/statii-reincarcare-vehicule-electrice-finantate-prin-pnrr
  (modified 2024-07-03), XLSX, Grand Total 7,673 stations; UAT + county names.

### L (ANAR)
- **Water cadastre** (`anar-hydrography`): https://data.gov.ro/dataset/hidrografie, **CC BY 4.0** (2026-12-04). Zipped
  shapefiles, Stereo70 (EPSG:3844) → WGS 84 via EPSG:15995 (~3 m). Used: rivers (4,917 polylines), natural lakes (387),
  reservoirs (1,933), dams (2,203). Dam holder never published.
- **Urban wastewater, Directive 91/271/EEC** (`anar-uwwtd`): package `raportare-directiva-91-271-ec`, CC BY 4.0
  (2026-12-06); treatment plants (1,622 rows) as `ro-wastewater-plants`. `uwwState`, `ISCON`/`NOTCON` not published
  (meaning not verified). Module [Anar](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anar/README.md).

### W (rail)
Checked 2026-12-04. Module [Infofer](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Infofer/README.md).

| Source | URL | Licence | Commercial use |
|---|---|---|---|
| Timetables, Informatică Feroviară (`infofer-timetables`) | https://data.gov.ro/organization/sc-informatica-feroviara-sa (9 packages, XML `trnIfSchema_v4.xsd`; 2026-2027 valid 2026-12-13 – 2027-12-11) | OGL-ROU-1.0 (8 packages) | allowed |
| Same, Ferotrafic TFI (`infofer-timetables-ccby`) | https://data.gov.ro/dataset/mers-tren-2024-2025-ferotrafic-tfi | CC BY 4.0 | allowed |
| Station positions (`gtfs-exporter-stations`) | https://github.com/vasile/data.gov.ro-gtfs-exporter, `cfr.webgis.ro/stops.geojson` at commit 736dfa2 (2024-12-28) | MIT ("Copyright (c) 2007-2025 Vasile Coțovanu"); README: "Please link back to this page if you are using this utility or the generated files" | allowed |

- No operator documentation; calendar semantics proven from the data (audit CT-02, 2026-12-05; README). Calea Ferată
  din Moldova (latest 2024-2025) and Regiotrans Brașov (2016-2017) have no current file: reported.

### K (wave 15)
No new source. Matrices read 2026-12-04: SOM101E (yearly "Anul" options = December), JUS109A/JUS107B (IGPR, police
stage), JUS104C/JUS107A (convictions), TFT0522 (domestic violence, from 1 Feb 2014), Eurostat `crim_gen_reg`. ESMS
(https://ec.europa.eu/eurostat/cache/metadata/en/crim_gen_reg_esms.htm): "Since 2019, figures include Theft (art.228…),
Aggravated theft (art.229…), Stealing for personal use…; For previous years the data provided included 'Burglary'" →
2019 theft flagged `definition_changed`. SCL104D 2024/2025 teaching staff 221,388 (182,051 without kindergarten); the
Ministry's 209,540 fit kindergarten + pre-university.

### Q (wave 15)
- **SEAP/SICAP contracts** (`seap-contracts`): packages `achizitii-publice-2022` … `-2026` (`agentia-pentru-agenda-digitala-a-romaniei`),
  CC BY 4.0 (2026-12-04). Attribution "Source: SEAP/SICAP open data, Agenția pentru Agenda Digitală a României, via
  data.gov.ro (CC BY 4.0)". 19 quarterly files, 929 MB. Build 2026-12-04: 3,027,069 rows; per year (contracts, lei,
  share on a place): 2022 109,891 / 124.9 bn / 26.2 %; 2023 101,430 / 142.5 bn / 40.9 %; 2024 104,854 / 133.1 bn /
  45.4 %; 2025 101,617 / 299.2 bn / 21.0 %. Winners never read.
- **MF "Lista entităților publice"** (`mf-public-entities`): package `listaentitatipublice` (`mfp`), OGL-ROU-1.0;
  `lista_ep_portal_01112026.xls`, 13,485 entities; 3,169 town halls. Module
  [Seap](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Seap/README.md).

### F (wave 15)
- **MDLPA programmes** (`mdlpa-programmes` CC BY 4.0, `mdlpa-programmes-ogl` OGL-ROU-1.0; ADR-0046): organisation `mdrap`
  (arbitrary slugs; found by title). CC BY: Saligny list, all Saligny and PNRR payments, PNDL payments from 2020-07;
  OGL: PNDL I/II lists, PNDL payments 2019-11 – 2020-06.
- Totals checked at build 2026-12-04 (on UATs + county councils + no place): Saligny list 4,671 objectives,
  51,084,020,300.17 lei = Σ "Total județ"; PNDL I 4,562 / 15,512,002,173.79; PNDL II 6,717 / 28,833,724,165.51;
  Saligny payments 33,096,204,517.28; PNDL payments 26,366,730,691.46; PNRR MDLPA payments 21,190,139,543.19 (repeats
  counted once). Firm names never read. Module
  [Mdlpa](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mdlpa/README.md).

### E (wave 15)
- **MIPE "Proiecte contractate"** (`mipe-projects`): https://data.gov.ro/dataset/proiecte-contractate (119 resources,
  modified 2026-07-09), OGL-ROU-1.0. Latest file per 2014–2020 programme. Module
  [Mipe](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mipe/README.md).

### R (wave 15)
- **RO-ADAPT climate projections** (`roadapt`; ANM and consortium, https://www.roadapt.ro). Licence
  (https://www.roadapt.ro/despre-licenta.php?lang=ro): "Datele publicate pe platforma RO-ADAPT sunt disponibile pentru
  utilizare/reutilizare sub termenii licenței Creative Commons Attribution 4.0"; commercial use allowed.
- Files `https://www.roadapt.ro/data/table/csv/{uat,jud,reg}/<code>_<rcp45|rcp85>_year_50_19710101_21001231.csv`
  (Last-Modified 2023-09-18); "50" = 50th percentile. UAT `ID` = SIRUTA (WFS check: 3,180 UATs match + 6 sectors).
- Findings: percentiles are across models, not grid cells (p_min–p_max of mean temperature 2.1–2.9 °C in every UAT).
  `tr` (tropical days, TX ≥ 30) is lower than `txge35`: looks like tropical nights; not published. Before 2005 the data
  is the models' reference run, not observations. Published to 2 decimals from wave 16.

### L (wave 15)
- **APIA LPIS** (`apia`, ADR-0049): packages `parcele_de_referinta_blocuri_fizice_apia_2025`, `…_2026`,
  `parcele_agricole_agionline_apia_2025` (zips 1.0–1.6 GB), CC BY 4.0 (`schema:license` too; 2026-12-04). Attribution
  "Source: APIA (Agenția de Plăți și Intervenție pentru Agricultură), LPIS reference parcels and parcels declared by
  farmers, via data.gov.ro (CC BY 4.0)". No farmer data ("Nu sunt incluse informații care ar putea conduce la
  identificarea directă a fermierilor"). Every row has a SIRUTA UAT code. data.gov.ro ignores `Range` (restart, not
  resume). Module [Apia](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Apia/README.md).

### V (wave 15)
Checked 2026-12-04 (organisation `autoritatea-electorala-permanenta`, 24 packages). ADR-0048, sensitivity `civic`.
Module [Aep](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Aep/README.md).

| Source | URL | Licence | Commercial use |
|---|---|---|---|
| AEP 2009–2019 (`aep-ogl`) | https://data.gov.ro/organization/autoritatea-electorala-permanenta | OGL-ROU-1.0 | allowed |
| AEP 2020 (`aep`) | …/alegerea-senatului-si-a-camerei-deputatilor-din-6-decembrie-2020, …/alegeri-pentru-autoritatile-administratiei-publice-locale-2020 | CC BY 4.0 | allowed |
| prezenta.roaep.ro (`aep-prezenta`) | `https://prezenta.roaep.ro/<election>/data/csv/simpv/presence_now.csv`, `…/history/data/json/elections.json` | **not stated** (no terms on the site or roaep.ro; O16) | unconfirmed |

- Turnout as AEP defines it: voters on every list ÷ permanent lists. Candidate names never read (a test checks).
- Check: 2024 mayors per party = the national file's "-mandate" sums (3,178).

### C (wave 15)
**Census 2021 tables 2.02 (ethnicity), 2.03 (mother tongue), 2.04 (religion)** per UAT (`Tabel-2.0x.1-si-Tabel-2.0x.2.xlsx`,
2023-06-30), licence as §2.1. Total + all 23 groups, sensitivity identity, no direction (ADR-0048). Țăndărei/Czech "**"
read as confidential.

### M (wave 15)
**Camera Deputaților** (`cdep-deputies`, ADR-0048), checked 2026-12-04: `https://www.cdep.ro/ords/pls/parlam/structura2015.ce?idl=1&leg=<year>`
and member pages. robots.txt disallows only `/declaratii/` (never read). No licence; legal notice
(`https://www.cdep.ro/ords/pls/dic/site2015.page?id=794`): reproduction "nu este autorizată decât în scopuri
necomerciale, cu respectarea integrităţii elementelor reproduse şi menţionarea sursei". Owner's reading (2026-12-04, on
legal advice, O12): public information, reusable with the source named and linked; Locatrix is non-commercial. Credit
"Source: Camera Deputaților, cdep.ro". Never taken: birth date or age, addresses, photo, CV, declarations (a test
fails on such a field). Module [Parliament](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Parliament/README.md).

### N (wave 16)
**USGS summary feeds, live in the browser** (`usgs-comcat`, ADR-0050), checked 2026-12-05:
`https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_{hour,day,week}.geojson`, CORS `*`, `max-age=60`, no key.
Licence (https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits): "USGS-authored or produced
data and information are considered to be in the U.S. Public Domain."; credit "Credit: U.S. Geological Survey". Never
stored or published; fetched at most once a minute while the layer is on. Published as `ro-usgs-earthquakes` (M2).

### Y (wave 16)
No new source: `mipe-projects` POIM gives `ro-eu-projects-poim-county` by "Județ" (where the project is carried out,
not the beneficiary's seat). 2,387 projects: 2,140 in one county, 228 several, 7 a region, 12 national.

### A (wave 16)
Checked 2026-12-05, no new source id: parliament 2012 (`aep-ogl`, https://data.gov.ro/dataset/alegeri-pentru-camera-deputatilor-si-senat-2012,
82.3 MB CSV, OGL-ROU-1.0), presidential 2019 and voters by age and sex 2019–2025 (`aep-prezenta`, licence not stated).
AEP's national totals (elections.json) equal the files' sums: presidential 2019 r1 9,359,036, r2 10,030,773; European
2019 9,330,178; referendum 2019 7,913,195; locals 2020 8,420,741; parliament 2020 6,058,625. Parliament 2012 7,694,180
voters of 18,423,066 (BEC 41.76 %, quoted by https://www.economica.net/?p=40620).

### D (wave 16)
- **Senatul României** (`senat-senators`): https://www.senat.ro/FisaSenatori.aspx, checked 2026-12-05; no robots.txt. Legal
  notice (now https://www.senat.ro/juridic.aspx): the same non-commercial wording as cdep.ro, so O12 applies. Taken:
  name, group, party, constituency, page link; never the date of birth or photo.
- **cdep.ro alphabetical list** (`cdep-deputies`): national-minority deputies and members the constituency pages omit.

### G (wave 17)
City transit from static GTFS (ADR-0054; kind `gtfs-static`), checked 2026-12-05. Since ADR-0074 (owner 2026-12-07)
all feeds are also drawn as scheduled trips, not only counted. Module
[Sources/Gtfs](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Gtfs/README.md).
- **TPBI Bucharest–Ilfov** (`gtfs-tpbi`): https://gtfs.tpbi.ro/regional/BUCHAREST-REGION.zip. **Licence not stated**:
  https://tpbi.ro/termeni-si-conditii/ grants none ("Conținutul … este proprietatea TPBI … protejat de legislația
  privind proprietatea intelectuală", about the website); `feed_info.txt` FlashWeb IT, `attributions.txt` ADTPBI.
  Commercial use not stated; O16.
- **external.gtfs.ro** (16 city feeds: Arad, Bistrița, Brăila, Călărași, Cluj-Napoca, Constanța, Craiova, Dej, Focșani,
  Iași, Mediaș, Oradea, Satu Mare, Sinaia, Tulcea, Zalău): **licence not stated** (no terms on external.gtfs.ro or
  gtfs.ro); O16.

### B (wave 17)
**Census 2021 table 7.8** (building age, county only; `RPL2021_Tabel-7.8.xlsx`, 169,805 B, 2026-02-20), source
`ins-census-2021`, licence as §2.1 (re-read 2026-12-05). Periods + "not available" = total and types = total in every
sheet; counties = ROMANIA in every column.

### S (wave 17)
**Senatul României, older legislatures** (`senat-senators`): form posts per session (legal notice re-read
2026-12-05, unchanged). Senators listed vs seats: 2008 137 (137), 2012 178 (176), 2016 142 (136), 2020 151 (136), 2024
137 (134): the difference is replacements. Cluj 2020 checked by hand. Method: Parliament README.

### E (wave 17)
**Local elections 2016** (`aep-ogl`): https://data.gov.ro/dataset/alegeri-pentru-autoritatile-administratiei-publice-locale-2014-t1
(titled "… 2016 tur 1") and `…-2014-t2`, OGL-ROU-1.0 (2026-12-05). Checks against BEC
(https://locale2016.bec.ro/wp-content/uploads/2016/06/Comunicat-10.06.2016.pdf p. 11): a1 = 18,161,493, b = 8,893,666,
3,184 mayors; per party = BEC's `SIAL2016_Situatia_mandatelor_partide.xlsx` (PSD 1,677, PNL 1,081, UDMR 195, ALDE 64,
independents 53, UNPR 26, PSD + UNPR 19). **Locals 2008: no file found** (data.gov.ro none; roaep.ro and
alegeri.roaep.ro behind reCAPTCHA, not passed; Internet Archive copy without data; beclocale2008.ro for sale).

### E (wave 18)
INS TEMPO ART101B, SCL101C, ART112A (`ro-libraries-uat`, `ro-education-units-uat`, `ro-spectators-uat`), licence re-read
2026-12-05. SCL101C counts units, not buildings (no overlap with SCL105B or SCL103D).

### D1 (wave 20)
INS TEMPO ART103B/ART103D (performing institutions; ART103B ended 2017), SCL106B, SCL107B (county only), licence re-read
2026-12-06 (adds "the scope of the request for re-use is for creating new information products and services, other
than the existing ones"). SCL109B and ANPIS VMG done in D6.

### D2 (wave 20)
`ro-wastewater-agglomerations` (`anar-uwwtd`, CC BY 4.0, 2026-12-06): Article 15 agglomerations 2022, 2,978 points.
Compliance (Article 17) has no coordinates: not shown. RAN: D5.

### D3 (wave 20)
- `ro-cnair-main-roads` (source `cnair-main-roads`, module
  [Cnair](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cnair/README.md)): main roads outside
  agglomerations of the strategic noise maps (Directive 2002/49/EC art. 7, Law 121/2019), data.gov.ro package
  `drumurile-principale-din-romania-din-afara-aglomerarilor-art-7-din-directiva-2002-49-ce` (Ministerul Mediului, Apelor
  și Pădurilor; modified 2026-03-24). **CC BY 4.0**, commercial use allowed, checked 2026-12-06. Roads of CNAIR S.A.,
  Consiliul Județean Timiș, Consiliul Județean Bihor and Primăria Voluntari: all four credited.
- The page: "Acest set de date reprezintă versiunea oficială [...] pentru care au fost realizate hărți strategice de
  zgomot aferente etapei a IV-a (termen 30 iunie 2022)"; "Utilizatorii au obligația de a indica în mod clar orice
  modificări aduse datelor și nu trebuie să creeze impresia că seturile de date modificate reprezintă informații
  oficiale"; "Setul de date se actualizează în 2027." Attribution: "converted and simplified by Locatrix, not the
  official version". ATOM feed (geonoise.mmap.ro) gives no temporal extent: period "Noise maps, stage IV (2022)".
- `MajorRoadSource299_outsideagg.gpkg`, 3,715,072 B: 299 LINESTRING rows, EPSG:3035, `last_change` 2024-04-12; no person
  fields; no new package.

### D4 (wave 20)
City GTFS feeds added to `ro-city-transit`, checked 2026-12-06; hub `https://external.gtfs.ro/metadata/feeds.json` names
each feed's origin. Drawn as scheduled trips since ADR-0074.
- **Licence not stated** (O16, commercial use unconfirmed; no terms text on any page): Sibiu (Tursib,
  `https://tursib.ro/trasee/gtfs`), Timișoara (SMTT/STPT, `https://smtt.ro/transit/gtfs/maps/smtt-timisoara-ro.zip`),
  and from `https://gtfs.opendev.ro/GTFS-<n>.zip` (community host): Reșița 300, Buzău Transbus 301, Târgoviște 306,
  Suceava 328, Râmnicu Sărat 322, Odorheiu Secuiesc 320, Botoșani 332.
- Brașov (RATBV): unofficial feed from OpenStreetMap by osm2gtfs (`https://github.com/szjozsef/osm2gtfs`, code GPL-3.0):
  data ODbL 1.0 (openstreetmap.org/copyright), attribution and share-alike; commercial use allowed.
- Galați (Transurb): `https://codeberg.org/rapiteanu/public-transport`, `LICENSE` "Attribution 4.0 International" (CC BY
  4.0) built on OSM data (ODbL); commercial use allowed.
- Not added: Ploiești (GTFS-305, calendar to 2080-12-31, beyond the kind's ten years), Buzău county coaches, Vrancea
  county (`cjvrancea.ro/gtfs.zip`), Tegaltrans, Navrom Bac (not city transit).

### R (wave 20)
**Local budgets 2015–2023** (`mdlpa-local-budgets-site`, raw `mdlpa-dpfbl`), found 2026-12-06 on the Ministry's page
http://www.dpfbl.mdrap.ro/sit_ven_si_chelt_uat.html (one Annex 24 workbook per year, 1999–2025). Not on data.gov.ro
(searched again 2026-12-06). **Licence not stated** (O16): "Termeni și condiții" (http://www.dpfbl.mdrap.ro/termeni.html)
names none; footer "Copyright © 2009 - DIRECŢIA PENTRU POLITICI FISCALE ŞI BUGETARE LOCALE - Toate drepturile
rezervate"; commercial use unconfirmed. HTTP only (expired https certificate).
- Provenance: the site's 2014 file is byte-identical to data.gov.ro's (SHA-256 `8c377f92…`); its 2024 file equals
  data.gov.ro's except 34 working cells. Years on data.gov.ro always win; the site gives only 2015–2023.
- National council value = Σ 41 councils equals the Ministry's "total CJ" in every year 2015–2023. National UAT revenue
  (lei): 2015 49,015,021,116; 2016 48,151,984,508; 2017 50,751,573,639; 2018 43,866,460,578; 2019 51,894,634,893; 2020
  59,322,637,810; 2021 65,927,907,984; 2022 74,055,624,677; 2023 89,653,663,703 (2018 lower in most counties, not
  explained). 2025 (`Anexa24_2025.xlsx`) is a new layout, not read. Defects: Mdlpa/LocalBudgets README.

### M2 (wave 20a)
No new source. USGS live layer renamed `ro-usgs-earthquakes` (`formerIds: ["usgs-earthquakes"]`); Wikidata P1770 read
from the Romanian pack.

### D5 (wave 20)
- `ro-ran-archaeological-sites` and `ro-ran-sites-uat` (source `inp-ran`, module
  [Inp](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Inp/README.md)): INP National
  Archaeological Repertory, package `repertoriul-arheologic-national` (modified 2025-11-03), EDM XML of 2025-10-14
  (71,827,994 B). **Two licence statements**: CKAN `uk-ogl` (OGL-ROU-1.0), but all 27,502 records state `edm:rights`
  http://creativecommons.org/licenses/by-sa/4.0/. The stricter is followed: CC BY-SA 4.0, overlay published under it
  (ADR-0018 mechanism); both allow commercial use. The builder checks the package licence and every record's rights.
- Only 949 sites (3.5 %) have coordinates (2017 CSV: 6,447 of 16,133): 926 published; 20 unreadable, 3 outside the
  country, 110 in another county than the record's (reported). All 27,502 placed per UAT by SIRUTA. Never read:
  descriptions, creators, contributors, addresses, images.

### D6 (wave 20)
- **ANPIS VMG** (`anpis-vmg`, https://data.gov.ro/dataset/vmg, modified 2025-07-24): OGL-ROU-1.0 (2026-12-06; build fails
  if it changes). 72 monthly files 01/2018 – 12/2023, county aggregates, no personal data. Hand-checked: Alba 2023 mean
  beneficiaries 3,425.08 and 12,062,336 lei; national 2022-02 159,753 (= ANPIS TOTAL). Module
  [Anpis](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anpis/README.md).
- **INS TEMPO SCL109B** (graduates, 69 levels × 5 forms, 1990–2024): two specs with `fixed`. 1994 evening and
  reduced-attendance county rows do not add to INS's national rows (`check.sums`). Hand-checked: Alba 2024 7,376; Cluj
  2023 28,536; country 2022 504,991.

### C (wave 21)
**ANM daily climate grids** (`anm-climate-grids`): package `date-meteorologice-zilnice-gridate`, files
`https://opendata.meteoromania.ro/data/daily/<var>/daily_<var>_<year>.nc`, CC BY 4.0 (2026-12-07); ANM's portal
https://opendata.geo.meteoromania.ro/: "Licență deschisă CC BY 4.0: reutilizare liberă, inclusiv în aplicații comerciale
și cercetare, cu menționarea sursei ANM." Read with PureHDF 2.2.0 (MIT, ADR-0068). The `history` attribute holds a
person's name and e-mail: not copied. Hand-checked (h5py + shapely): Cluj-Napoca 2025 tmax 15.98 °C, Moroeni 1961 frost
days 147.66, Năsturelu 2000 precipitation 334.3 mm. Module
[Anm](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anm/README.md).

### R (wave 23)
**CESTRIN road programme** (`cestrin-road-programme`): FeatureServer
`https://services9.arcgis.com/HV2pGmqrtzvagcSy/arcgis/rest/services/ProgramConstructie/FeatureServer/0` (keyless),
checked 2026-12-08. Items `210f9dcdbeaf48349e3ed19e92ee2f19` and `c9936c41e2ae4440880efeecfeafd9f3`: `licenseInfo`
null/empty, `accessInformation` empty, `copyrightText` empty: **licence not stated**, commercial use unconfirmed, credit
"public information, reusable with credit (Law 179/2022)". Not published: `created_user`, `last_edit_user`,
`sursa_geometrie` (names people). In use 2026-12-08: 1,379.2 km motorway, 145.1 km expressway. Module
[Cestrin](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cestrin/README.md).

### P (wave 23)
**CESTRIN roadside layers** (`cestrin-roadside`, ADR-0061): `https://www.arcgis.com/sharing/rest/search?q=owner:cestrin`
(43 items, 2026-12-08); `ParcariPublic`, `SpatiiServiciiPublic`, `BenzinariiParcariCNAIRPublic`, `BezinariiPublic`
(misspelled; last edits 2020). `licenseInfo` and `accessInformation` empty: licence not stated, as R (wave 23). Not
published: `descriere`, `beneficiar`, `avizate_neavizate`. Hand-checked: parking 4365 (PLOSCA, DN6 km 106+504), fuel
28964 (DN2 383+490, Suceava).

### S (wave 23)
**SITUR registers** (`situr-tourism`, ADR-0076): https://se.situr.gov.ro/OpenData/OpenDataMain, exports
`https://se.situr.gov.ro/OpenData/ExportToExcel?type=<list>`. **Licence: none stated** (2026-12-08: no licence, terms or
reuse text on any page); used as public information reusable with credit (Law 179/2022; INS by phone 2026-12-08);
commercial use unconfirmed. 13 lists (accommodation 32,394 rows). Hand-checked: Brașov county 3,116 units and 52,647
bed places; Bucharest 894 agencies. Module
[Situr](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Situr/README.md).

### T (wave 24)
- **Business statistics by spec files** (ADR-0077; `ins-tempo`, `eurostat`, licences as above, re-read 2026-12-09):
  TEMPO INT101O, INT101R, INT101Y, INT102D, INT104D, INT105D, INT105E (`tempo-county`); Eurostat `bd_hgnace2_r3`,
  `bd_size_r3` (`eurostat-regional`).
- Measured 2026-12-09: INT102D/104D/105D/105E have TOTAL and 01–03 lines only for 2008–2012 and only for country and
  regions; INS rounds to whole million lei (a region differs from its counties by 1 in about a third of line-years, so
  no `sumsTo`); 784–920 county-year values confidential ('c') or missing. INT101Y RO21 2013 5,755 vs 5,760 summed;
  Eurostat deaths 2011 country 110,789 vs 110,677 (kept, warned).
- Hand-checked: INT102D Bihor 2008 line G 34,256; `bd_hgnace2_r3` Bihor 2019 30,795 active, 3,699 births; Maramureș
  2023 14,398 enterprises / 512,137 = 28.1136 per 1,000.

### R (wave 24)
**ONRC trade register** (`onrc-firms`, ADR-0077, DPIA Research 13): organisation `onrc`, newest `firme-DD-MM-YYYY` +
`nomenclatoare-` package. Read 2026-12-09 (`firme-03-12-2026`): CC BY 4.0 (`license_url` and `schema:license`); the
builder refuses another. `OD_FIRME.CSV` 698,962,892 B, 4,245,950 rows (name/CUI/EUID/address/web skipped at parse).
Never downloaded: `OD_REPREZENTANTI_LEGALI`, `OD_REPREZENTANTI_IF`; `OD_CAEN_AUTORIZAT` not read. Seats placed
4,238,727 of 4,241,241 (99.94 %). Hand-checked: Ciugud 868 firms / 421 in operation / 58 registered 2025; Cluj-Napoca
123,096 / 53,895 / 4,328; Bucharest 781,215 / 355,947 / 34,103. Module
[Onrc](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Onrc/README.md).

### F (wave 24)
- **MF annual financial statements** (`mf-statements` CC BY 4.0 2019–2025, `mf-statements-ogl` OGL-ROU-1.0 2008–2018;
  ADR-0077): organisation `mfp`, `situatii_financiare_2008` … `_2025` (2024: `…_2024_actualizat` wins). Filers 664,251
  (2008) … 968,703 (2024).
- **ANAF taxpayer identification** (`anaf-identification`, CC BY 4.0, 2026-12-09):
  `date_de_identificare_platitori_actualizate_iunie_2026`, 2,647,764 tax codes; 2021 file as fallback (+242,496). Never
  read: name, street, number, phone, fax, postcode. Module
  [Mf](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mf/README.md).

### H (wave 24)
- **ONRC snapshot history** (`onrc-firms-ogl` OGL-ROU-1.0 up to `…data_de_02mai2020`, `onrc-firms` CC BY 4.0 from 01
  August 2020; read 2026-12-09 on every build): 63 complete snapshots 2013-10-21 – 2026-12-03; 14 chosen (closest to
  1 January within 70 days + newest), 83 files, 7,423,341,772 B. Since 2024 ONRC writes codes as `J2014001572130` and
  rewrote older ones: both forms matched as one.
- `ro-onrc-register-stock` 1,381,138 → 2,047,419 (2013–2026). Against Eurostat enterprise deaths (RO 2014–2019: 65,242;
  66,147; 68,645; 68,425; 76,475; 85,651): ONRC removals of all forms are 1.07–1.58 times those, of companies only
  0.53–0.97 times. A death is an active enterprise that stops; a removal is a legal act, often years later.

### C (the items wave (2026-12-11))
- No new source: records behind counts (ADR-0083) from sources already used. Licences as recorded: Anghel Saligny list
  (`mdlpa-programmes`, CC BY 4.0), PNDL I/II lists (`mdlpa-programmes-ogl`, OGL-ROU-1.0), PNRR chargers
  (`pnrr-ev-chargers`, CC BY 4.0), MIPE contracted projects (`mipe-projects`, OGL-ROU-1.0); all allow commercial use.
- Columns read for the records: allocation lists' objective title ("Denumire(a) obiectiv(ului) de investiții"),
  Saligny's "ID", the years of the lei column; MIPE's "Titlu proiect", "Stadiu proiect", start and end dates, and (never
  published) beneficiary, partners and "Tip beneficiar", used only to leave out titles that would name a beneficiary.
- MIPE 31.08.2025 lists: 12,498 placed projects, 7,380 without a title (company projects by beneficiary type; titles
  naming a beneficiary or a company form). Dates come as date cells (month first) or text (day first), written ISO.

### G (the details wave (2026-12-11, second))
- No new source: source tables and "totals only" listings (ADR-0084) for sources already used.
- TEMPO deep link (checked 2026-12-11, one request at a time): the newer interface
  (`http://statistici.insse.ro:8077/tempo-online/`, an Angular app) has one route `pages/tables/insse-table` with no
  matrix parameter, so no link to one table; the classic interface opens one matrix's query page by code:
  `http://statistici.insse.ro/tempoins/index.jsp?page=tempo3&lang=ro&ind=TUR101C` (HTTP 200, "TUR101C - Structuri de
  primire turistica…", years to 2026) and `…&lang=en&ind=INT101O` ("INT101O - Active enterprises…", years to 2025).
  HTTP only (HTTPS does not answer). Licence as recorded: INS reuse terms (Research 06).
- Eurostat data browser `https://ec.europa.eu/eurostat/databrowser/view/<code>/default/table`: HTTP 200 for
  `bd_hgnace2_r3` and `demo_r_pjanaggr3` (2026-12-11; the page is an app, so the dissemination API was asked too: it
  knows `bd_hgnace2_r3`). Licence as recorded: Eurostat reuse, commercial use allowed with "Source: Eurostat".

### B (wave F)
- No new source: local budgets 2025 from the page already used (`mdlpa-local-budgets-site`, raw `mdlpa-dpfbl`),
  http://www.dpfbl.mdrap.ro/sit_ven_si_chelt_uat.html, checked 2026-12-14 (one request each, generic User-Agent): the
  page is unchanged (SHA-256 a4c2753e…), links "Situaţia veniturilor şi cheltuielilor - Anul 2025 - lei RON"
  (`venituri_si_cheltuieli_uat/Anexa24_2025.xlsx`, 3,527,187 bytes, Last-Modified 27 Aug 2026) and nothing for 2026.
  Licence as recorded (O16): still none stated; footer "Copyright © 2009 - DIRECŢIA PENTRU POLITICI FISCALE ŞI BUGETARE
  LOCALE - Toate drepturile rezervate"; commercial use unconfirmed. Not on data.gov.ro (package
  `politici-fiscale-si-bugetare-locale` lists 2024 only in the cached copy of 2026-12-02, metadata 2026-04-03).
- The 2025 workbook: six sheets stacking the 42 counties, columns 1–50 of the 2024 table (same codes); rows give the town
  hall's fiscal code, not SIRUTA. Read into the same lines (module README).

### G (wave F)
- **Ploiești city transit** (`gtfs-ro-ploiesti`, in `ro-city-transit` and the `transit` step): Transport Călători Express
  Ploiești, `https://gtfs.opendev.ro/GTFS-305.zip` (listed on `https://external.gtfs.ro/metadata/feeds.json` as
  "agency+self"; Last-Modified 2026-12-10; 839,279 B). **Licence not stated** (O16, commercial use unconfirmed), checked
  2026-12-14: no licence file or field in the feed; `agency_url` ratph.ro now only says "Ne-am mutat pe tceph.ro";
  tceph.ro's home page has no licence, terms or copyright text; gtfs.opendev.ro's root returns 404. Calendar
  2024-07-01 to 2080-12-31: averaged from the build date to the end of its dated service with the most trips
  (`LV_An scolar`, 2,685 trips, to 2027-06-18; plan 2026-12-14, question 9, amended).
- `ro-wastewater-agglomerations`: the generated load (`aggGenerated`, "247,953") is now read as a number with the
  `points` option `thousandsSeparator` ","; same source and licence (ANAR, data.gov.ro, CC BY 4.0).

### M (wave F3)
- **INS CAEN Rev.2 - CAEN Rev.3 correspondence** (`ins-caen`, in `ro-mf-statements-caen` for 2025): page
  https://insse.ro/cms/ro/caen, file
  `https://insse.ro/cms/files/CAEN/Tabel-Corespondenta-CAEN-Rev.2-CAEN-Rev.3_septembrie-2026.xlsx` (65,800 B,
  Last-Modified 14 Sep 2026, SHA-256 19a1f2e6…c4b68e; sheet "CAEN Rev.2 - CAEN Rev.3", 975 rows, 615 Rev.2 and 651
  Rev.3 classes; the page also links the 30 May 2025 edition, which the September 2026 one corrects after Eurostat's
  July 2026 changes to the NACE Rev.2 - Rev.2.1 table). Checked 2026-12-14 (one request each, generic User-Agent). The
  page says CAEN Rev.3 is NACE Rev.2.1 one to one, in force from 1 January 2025 (INS Order 377/2024). **Licence**: none
  on the page or the file; INS's re-use conditions (https://insse.ro/cms/en/content/re-use-ess-statistics): "the Source
  of information has to be very precise quoted, with reference to the title of the survey and to the year of the
  datasets", "any distorsion from the original meaning of data is not allowed"; commercial use as recorded for INS
  (Research 06, owner 2026-12-02). Kept unaltered as code pairs in `Countries/RO/Sources/Mf/CaenRev3Table.cs`.

### E (relations wave)
- **No new source.** `ro-census-2021-identity-shares` (ratio, 69 indicators `<group>_share`, sensitivity identity) divides
  each group of `ro-census-2021-{ethnicity,mother-tongue,religion}` by the same table's total (INS RPL2021 tables 2.02,
  2.03, 2.04; source, licence and re-use terms as recorded for `ins-census-2021`). Denominator chosen over population by
  domicile because domicile understates the shares wherever it exceeds residents (research 2026-12-17, identity §1).
- Census confidential cells (`*`) are counted per table in the build report (`census.confidential-gap`: residents in no
  published group of their row, largest gaps by place id, persons the county rows hold that the UAT rows hide); never
  filled.
- A register ÷ census ratio (population by domicile ÷ census residents, 2021) is **not** published: it is
  1 ÷ (1 − `absent_population_share` ÷ 100) from the same two inputs (Vaslui city 53.18 % ↔ 2.136×), so a rank copy of
  `ro-absent-population-share`.
