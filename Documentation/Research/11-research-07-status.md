# Research 11: candidate sources still open, and six built from Research 07 (2026-12-05, updated 2026-12-11)

Research 07 (the owner's list of 2026-12-04 and fourteen area notes) and Research 10 (ANCOM, ANRE, Urban Atlas, census
building age, city GTFS) are built or ranked; the notes are in git history. Every built source keeps its licence
evidence in its `*.source.json` and module README, and the catalog lists what is built. This note keeps only §1, the
candidates **not** built and why, and §2, the evidence for six candidates (all built since; cited from code). Live
sources: [12-keyless-live-sources.md](12-keyless-live-sources.md); webcams: [09-webcams.md](09-webcams.md); crime and
integrity: [08-integrity-per-uat.md](08-integrity-per-uat.md).

Gotcha: data.gov.ro ignores suffix range requests (`curl -r -65536` sent a whole 1 GB file). Do not rely on them.

## 1. Candidates not built

| Candidate (publisher, where) | Licence seen | Why not built | Next step |
|---|---|---|---|
| TEMPO JUS105C prisons, SAN103B crèches (2013 only), AGR108B/109B/201B/202B (1990–2003), TJW0922 and POP309C (national) | INS terms | Sparse, one year, stale or no geography | None |
| ANRSC operator licences (`evidenta-licente-anrsc`, 132 XLS, 2018+) | CC BY 4.0 | Files not opened; operator and area are free text | Column check |
| ANPM landfills and waste transfers (`deseuri_transferate`, `depozitare-deseuri`); IPPC installations (`lista-instalatiilor-ippc`, 2016–2021, no coordinates) | IPPC: OGL-ROU-1.0 | Files not opened | Column check |
| IGI temporary protection and asylum per county (`set-de-date-protectie-temporara-si-cereri-de-azil-ucraina`, 60 sets) | CC BY 4.0 | Years stop in 2022 | Wait for newer files |
| ANCPI property sales, mortgages and registered area per county (`dinamica-vanzarilor-de-imobile-*`, `dinamica-ipotecilor-*`, `dinamica-suprafetelor-inregistrate-*`), monthly 2016–2024-02 | CC BY 4.0 (OGL-ROU-1.0 before 2019) | County only; stopped 2024 | Maybe |
| MDLPA seismic-risk building payments (`cladiri-risc-seismic-2025-xslx`); PUG/RLU payments | CC BY 4.0 | Columns not read | Column check |
| Ministry of Health unit pages (https://ms.ro/ro/unitati-sanitare/, ~300 pages with address and coordinates) | None stated | HTML only, no download, no beds or open/closed field | None (counts are built from `spitale-unitati-paturi`) |
| Ministry school points (plusedu.ro and the ministry network) | plusedu.ro asks for credit with a link | The network file has no coordinates, so OSM still draws school points (closed schools such as Cisnădioara remain) | Geocode or flag by count per UAT |
| ANPIS minimum inclusion income (`raport-privind-ajutorul-social-venitul-minim-garantat`, 22 monthly files 2024, county) | OGL-ROU-1.0 | Not read; the built VMG series ends in 2023 | Extend `anpis-vmg` |
| Buildings: Microsoft Global ML Building Footprints (107 files, ~1.02 GB, release 2026-02) | "licensed by Microsoft under the CDLA Permissive 2.0" | Heavy; ML estimate | Raster/large-file ADR (C6) |
| EUBUCCO (TU Berlin/ETH/PIK, v0.1 2022) | ODbL (Zenodo record) | Romania mostly OSM/Microsoft-derived | No |
| Google Open Buildings | CC BY 4.0 or ODbL | Does not cover Europe | No |
| GHSL grids (EC JRC) | CC BY 4.0 ([05-gods-eye.md](05-gods-eye.md) §4) | Raster zonal stats | Maybe |
| Copernicus Urban Atlas (FUAs over 50,000 people; 2006–2021 editions) | "full, open and free" (Reg. 1159/2013) per search; pages answered 503; download may need an account | Cities only; licence text not read | Owner: account allowed? |
| ANCOM fixed-broadband classes per locality (0, 2–30, 30–100, 100+ Mbps), only as sheets inside consultation files (e.g. https://www.ancom.ro/uploads/forms_files/Anunt_Consultare_Publica1614084607.pdf, 2021; a 2024 one) | None stated; data.gov.ro has 0 ANCOM sets; `/date-deschise` 404 | Not a stable download; locality names, no SIRUTA | Owner decision |
| ANRE prosumers per county (monthly; press: 385,791 on 2026-08-31, Ilfov 21,647); only file found https://anre.ro/wp-content/uploads/2023/08/Anexa-situatie-prosumatori-30.06.2023.pdf | Not read (certificate errors) | No current file; no per-UAT connection or price data | Manual read of ANRE's monitoring page |
| Transelectrica (grid, generation) | Not found | National only; no download (ENTSO-E not checked) | No |
| MF arrears (2013), UAT revenue 1999–2014 (1999–2005 built), SMIS 2014–2016, procurement before 2022, EU absorption 2021–2027 (programme level), e-licitatie.ro and MySMIS portals | OGL-ROU-1.0 / CC BY 4.0 | Stale, per company, not per place, or portals without downloads | Maybe |
| mfinante.gov.ro budget execution per UAT | Not read | Refuses automated requests | A check in a browser by the owner |
| AFIR/APIA payments (plati.afir.info, 3.1 M rows, locality names) | None seen | Names beneficiaries (persons) | No |
| Elections: party results beyond the mayor's party | AEP: see the `aep-*` source records | Sensitive (ADR-0048); owner decision | Owner |
| Census 2021 education, disability, commuting (county only); "Lista localităților izolate și dispersate" (not opened) | INS terms | County only or not opened | Maybe |
| MPs' bills, votes, attendance (cdep.ro roll-call XML) | cdep legal notice (see `cdep-deputies`) | XML names members without a member id | Maybe |
| OpenFlightMaps LR (aerodromes, airspace) | "the right to use the database for any use, including commercial exploitation, free of charge", with credit and an error-report duty | File format not seen; unusual duty | Maybe |
| TeleGeography submarine cables | Screenshots CC BY-SA 4.0; "Access to the underlying databases remains restricted to paying subscribers" | No open data | No |
| Port and Danube freight (INS PDFs, Danube Commission reports) | Not read | Per port, not per place | Maybe |
| Vitalitatea Culturală a Orașelor (46 cities, 2010–2016); BNR libraries CASIDRo/ISIL (names a director); LMI per-county PDFs (no coordinates); INP movable heritage (objects); Wiki Loves Monuments 2012 | OGL-ROU-1.0 / CC BY 4.0 | Old, composite, personal names or not places | No |
| References, not sources: ARSC maps and energy projects (third-party compilations), Bucureștiul Meu, cfr.webgis.ro, FreeCam, fiipregatit.ro, RoDiaspora, CesiumJS, deck.gl, the "God's Eye View" repository | — | Not data | None |

## 2. Six candidates (read 2026-12-05; all built since)

Pages read one request at a time per host. data.gov.ro's licence page (`https://data.gov.ro/pages/licence`) says the
portal "a integrat Licenta pentru o Guvernare Deschisa - OGL ROU 1.0", that SGG recommends CC BY 4.0 since July 2020,
and (Law 179/2022, art. 11) "Seturile de date publicate anterior sub licenta OGL-ROU 1.0 raman in continuare sub aceasta
licenta"; its CC BY 4.0 summary says "Adaptezi ... cu orice scop, chiar si comercial".

### Candidate 1: more TEMPO culture and education tables
- ART101B libraries by category, SCL101C education units by level, ART112A spectators (also ART103B, SCL106B/107B/109B).
  INS reuse terms (`https://insse.ro/cms/en/content/re-use-ess-statistics`): "the Source of information has to be very
  precise quoted ... any distorsion from the original meaning of data is not allowed" (Research 06).
- Coverage (TEMPO metadata 2026-12-05): ART101B 2 categories × 42 counties + 3,182 localities, 31 years; SCL101C 13
  levels × 3,183 localities, 34 years; ART112A 105 localities, 21 years. Built: `ro-libraries-uat`,
  `ro-education-units-uat`, `ro-spectators-uat`, `ro-performing-institutions-uat`.

### Candidate 2: companies per UAT (ONRC)
- `https://data.gov.ro/dataset/firme-04-11-2026`, ONRC, "Creative Commons Attribution 4.0". CSV with `^`: `OD_FIRME.CSV`
  696,515,538 bytes, `OD_STARE_FIRMA.CSV` 92 MB, `OD_CAEN_AUTORIZAT.CSV` 439 MB; `OD_REPREZENTANTI_*` (persons) never
  read. Built as the `ro-onrc-*` datasets (DPIA: [13-business-registers-dpia.md](13-business-registers-dpia.md)).

### Candidate 3: social assistance (VMG) per county
- `https://data.gov.ro/dataset/vmg`, ANPIS, OGL-ROU-1.0; 72 monthly files 01/2018–12/2023, Latin-2 with broken header
  characters, 42 county rows (population, paid beneficiaries, suspended, total paid, average paid). Built as the
  `ro-minimum-income-*` datasets.

### Candidate 4: wastewater agglomerations (Directive 91/271)
- `https://data.gov.ro/dataset/raportare-directiva-91-271-ec`, Apele Române, "Creative Commons Attribution 4.0"; 12 CSVs
  (agglomerations 1.0 MB with name, NUTS, latitude, longitude, `aggGenerated` load in p.e., treatment shares,
  reporting period 2017–2018; plants 0.6 MB; discharge points 0.3 MB). Shares are operator-reported. Built as
  `ro-wastewater-agglomerations` and `ro-wastewater-plants`.

### Candidate 5: CNAIR road traffic sections (noise-map GPKG)
- `https://data.gov.ro/dataset/drumurile-principale-din-romania-din-afara-aglomerarilor-art-7-din-directiva-2002-49-ce`,
  Ministerul Mediului, Apelor si Padurilor, modified 2026-03-24, "Creative Commons Attribution 4.0". The page calls it
  the "versiunea oficiala" for the strategic noise maps, stage IV (deadline 30 June 2022), "se actualizeaza in 2027".
- GeoPackage `MajorRoadSource299_outsideagg.gpkg`, 3,715,072 bytes (also WMS and ATOM): 299 sections with annual
  traffic flow and length; roads of CNAIR, Timiș and Bihor county councils and Voluntari. One reference year (stage
  IV), labelled "modelled for the noise map". Built as the `ro-cnair-main-roads` overlay (source `cnair-main-roads`)
  ([transport-infra §1](07-candidate-sources/transport-infra.md#1-cnair--cestrin)).

### Candidate 6: archaeological sites (RAN)
- `https://data.gov.ro/dataset/repertoriul-arheologic-national`, INP, modified 2025-11-03, OGL-ROU-1.0. CSV 14,936,522
  bytes (2014-11-21; another 2017-06-07), `|`, UTF-8, with RAN and LMI codes, county, UAT, locality, **SIRUTA**, decimal
  coordinates, category, type, dating, state, and the discoverer's name and date (dropped: a person's name, ADR-0048);
  XML 71,827,994 bytes (2025-10-14). Built as `ro-ran-sites-uat` and `ro-ran-sites-per-100km2`.

### CESTRIN road programme (owner decision 2026-12-08)
The ArcGIS item's licence field is empty and no terms were found; the owner decided to use it, credited "licence not
stated; public information, reusable with credit (Law 179/2022)" ([06-ins-reuse-request.md](06-ins-reuse-request.md)).
Evidence: [transport-infra §1](07-candidate-sources/transport-infra.md#1-cnair--cestrin).
