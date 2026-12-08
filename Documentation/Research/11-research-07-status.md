# Research 11: what is left of Research 07 (2026-12-05)

Research only, written in wave 17 (agent R); no code, no pipeline. Docs only.

Method. The status column is checked against the published catalog (`src/UI/public/data/catalog.json`: 192 datasets,
17 overlays, 1 live layer, 5 scenes, ids read with `jq`), the spec files under `Locatrix.BusinessLogic/Countries/RO/Specs`
and the builders in the module folders under `Sources/` and `Countries/RO/Sources/`. "Wave 17" means a wave 17 agent is building it in
parallel (G, B, S, E, K; `Roadmap/history.md` "Wave 17"); it was not in the catalog when this was written. Candidates come from the Research
07 README ([07-candidate-sources/README.md](07-candidate-sources/README.md)), `inventory.md`, `discovery.md`, the area
files and the owner's list ([07-candidate-sources-owner-2026-12-04.md](07-candidate-sources-owner-2026-12-04.md)).
Research 10 ([10-research.md](10-research.md)) already covers ANCOM, ANRE, Urban Atlas, census building age and city GTFS,
so those rows only point there.

## 1. Status of every Research 07 candidate

### 1.1 Built

| Candidate (Research 07 ref) | Built as |
|---|---|
| TEMPO ART107A readers, ART113A museum visitors (inventory 1) | `ro-library-readers-uat`, `ro-museum-visitors-uat` |
| TEMPO LOC108B building permits (inventory 1) | `ro-building-permits-uat` |
| TEMPO SOM101E registered unemployed (inventory 1) | `ro-registered-unemployed-uat` |
| TEMPO TUR101C/102C accommodation (inventory 1) | `ro-accommodation-uat` |
| TEMPO SCL105B, 108B, 110B, 111B, 112B school equipment (README 1) | `ro-school-facilities-uat`, `ro-school-buildings-uat` |
| TEMPO GOS112B public transport vehicles (inventory 1) | `ro-public-transport-vehicles-uat` |
| County TEMPO: JUS107B/109A/104C crime and convictions, TRN104F accidents, TAN0131 IGSU, POP206C deaths by cause, PNS101D/102D pensions, AGR301A/306A forests and timber | `ro-offences-solved-police-county`, `ro-persons-convicted-county`, `ro-road-accidents-county`, `ro-emergency-interventions-county`, `ro-deaths-by-cause-county`, `ro-pensioners-county`, `ro-average-pension-county`, `ro-forest-fund-county`, `ro-timber-harvested-county` |
| Derived indicators (correlations.md section 4) | `ro-absent-population-share`, `ro-pupils-per-school-age-child`, `*-per-capita` and `*-per-10k` ratios (some of the 14; not audited one by one) |
| Census 2021 ethnicity, mother tongue, religion (inventory 2) | `ro-census-2021-ethnicity`, `-mother-tongue`, `-religion` |
| Teachers (`cadre_didactice`) | `ro-teachers-by-grade` |
| Ministry school network (plusedu.ro cross-check) | `ro-school-network` (counts); points still from OSM (`osm-schools`) |
| Hospital beds, Ministry of Health lists | `ro-ms-hospital-beds-county`, `ro-ms-hospital-beds-per-1000`, `ro-beds-per-hospital` |
| ANCPI cadastre per UAT | `ro-cadastre-uat` |
| RO-ADAPT climate | six `ro-roadapt-*` datasets (modelled kind) |
| NASA FIRMS fires; earthquakes | overlays `firms-fire-detections`, `earthquakes`; datasets `ro-fire-detections-uat`, `ro-earthquakes-uat` |
| Weather stations, air-quality stations (ANPM, CC BY) | overlays `weather-stations`, `air-quality-stations` |
| ANAR rivers, dams, lakes; IGSU flood zones; protected areas | overlays `ro-rivers`, `ro-dams`, `ro-lakes`, `ro-flood-zones`, `ro-protected-areas`; `ro-flood-zone-share`, `ro-protected-area-share` |
| APIA land use | `ro-apia-agricultural-share`, `-declared-parcels`, `-reference-blocks` |
| Heritage: Wikidata monuments, INP museums, INP places of worship | overlay `wikidata-monuments`; `ro-wikidata-monuments-count`, `ro-inp-museums`, `ro-inp-worship-places` |
| PNRR EV chargers | `ro-pnrr-ev-chargers` |
| Procurement (SEAP) per UAT; EU projects | `ro-seap-contracts`; `ro-eu-projects`, `ro-eu-projects-poim-county` |
| Anghel Saligny, PNDL, PNRR (MDLPA) | `ro-saligny-allocations`, `-payments`, `ro-pndl-allocations`, `-payments`, `ro-pnrr-mdlpa-payments` |
| Elections: turnout, mayor's party (2020, 2024) | `ro-turnout-*` (five), `ro-voters-age-sex-*`, `ro-mayor-party` |
| MPs per county (cdep.ro, senat.ro) | `representation` artifact (`CdepParser`, `SenateParser`); the Senate only for 2024 so far |
| Rail stations and departures per UAT | overlay `rail-stations`, dataset `ro-rail-service` |
| Live layer: USGS earthquakes (G1) | live layer `usgs-earthquakes` |
| God's Eye scenes (12 designed) | 5 shipped: `waters-edge`, `how-far-to-care`, `register-and-map`, `air-we-breathe`, `public-money-per-person` |
| Local budgets, 17 datasets (the "2015-2023 gap") | `ro-local-budget-uat` and 17 siblings (MDLPA files, not mfinante) |
| OSM schools, hospitals, pharmacies, fuel and charging, transport stops, supermarkets | overlays and `ro-osm-*` datasets (already built before Research 07) |

### 1.2 In progress in wave 17

| Candidate | Agent |
|---|---|
| Static GTFS per UAT (rail community feed, city feeds; Research 10 `10-research.md` (bucharest-gtfs), `10-research.md` (city-gtfs)) | G |
| Census 2021 buildings by period of construction, county (Research 10 `10-research.md` (census-building-age)) | B |
| Senate before 2024 (older legislatures) | S |
| AEP locals 2008 and 2016: turnout, mayor's party | E |
| Consistency checks, official against OSM (README 1) | K builds the `checks` block (ADR-0055); the schools, pharmacies and hospitals checks themselves are not written yet |

### 1.3 Not built, and why

| Candidate (Research 07 ref) | Why not built | Next step |
|---|---|---|
| TEMPO ART103B, ART104A (ends 2017), ART102B/105A (county only), SCL106B/107B/109B (ART101B, SCL101C, ART112A built in wave 18: `ro-libraries-uat`, `ro-education-units-uat`, `ro-spectators-uat`) | Not requested yet; same builder | Candidate 1 below |
| TEMPO JUS105C prisons, SAN103B crèches (2013 only), AGR108B/109B/201B/202B (1990-2003), TJW0922 (national), POP309C (national) | Rejected in inventory 1: sparse, one year, stale or no geography | None |
| Per-UAT crime and integrity counts | No open data below county (`08-integrity-per-uat.md`) | None |
| Company counts per UAT (ONRC) (inventory 4.9) | 696.5 MB CSV; needs the name matcher and streaming | Candidate 2 |
| ANPIS VMG social assistance per county (inventory 4.3) | Not requested yet | Candidate 3 |
| Wastewater agglomerations, Directive 91/271 (inventory 3.10) | Not requested yet | Candidate 4 |
| CNAIR traffic sections, noise-map GPKG (transport-infra 1) | Not requested yet; reference year to confirm | Candidate 5 |
| Archaeological repertoire RAN (inventory 3.4) | Columns were never opened; now read, see below | Candidate 6 |
| CESTRIN road programme (228 polylines) and parking points | ArcGIS item has an empty licence field; no terms found | Owner (2026-12-08): use it, credited "licence not stated; public information, reusable with credit (Law 179/2022)" (Research 06); next wave |
| ANM 1 km daily grid, CORINE, GHSL (README 2) | Needs raster tooling and the C6 ADR; land.copernicus.eu answered 503 on 2026-12-04 | ADR first |
| Copernicus Urban Atlas, ANCOM, ANRE, Transelectrica | See Research 10 (cities only, licence blank, county only) | Per Research 10 |
| ANRSC operator licences (inventory 3.9) | Files not opened; operator and area are free text | Needs a column check first |
| ANPM landfills and waste transfers (inventory 5) | Files not opened | Column check first |
| IGI Ukrainian protection and asylum per county (inventory 5) | Years stop in 2022 | Wait for newer files |
| Vitalitatea Culturala, 46 cities, 2010-2016 (inventory 4.15) | Old, 46 places, a composite index (the app has no composites) | No |
| BNR libraries (CASIDRo, ISIL) (inventory 3.6) | Free-text addresses, 2021 snapshot; names a director | No (ADR-0048) |
| Heritage: LMI official PDFs, INP movable heritage, Wiki Loves Monuments 2012 (inventory 3.1, 3.1c, 3.5) | PDFs without coordinates; objects, not places; 2012 snapshot | No |
| Buildings: Microsoft footprints, Google Open Buildings, EUBUCCO, GHSL (cadastre-land 7-9, 11) | Large rasters or vectors; licence per source unread; needs the C6 ADR | ADR first |
| MF arrears, UAT revenue 1999-2014, financial statements, payer identification (public-money 4-8) | 1999-2005 local budgets already built; the rest is per company or 2013 snapshots | No |
| mfinante.gov.ro budget execution (owner list 38) | Refuses automated requests | A check in a browser by the owner |
| Procurement before 2022; e-licitatie.ro live portal; MySMIS; SMIS 2014-2016 (public-money 2, 11-14) | Older years not verified; portals have no downloads | Maybe |
| ANAF/ONRC companies as people (legal representatives file) | Names of persons (ADR-0048) | Never |
| Elections 2020 results per polling station, party results beyond mayor | Needs the sensitive-indicator rules; turnout and mayor's party are built | Owner |
| Census 2021 education, disability, commuting, "isolated localities" list (inventory 2) | County only or not opened | Maybe |
| Bills, votes, attendance of MPs (parliament.md) | The artifact holds the members and counters only; roll-call XML has names without member id | Maybe |
| Live: aircraft, ships, trains, traffic, webcams, ANM warnings, Open-Meteo, EMSC (README 3) | Live layers need a proxy ADR (M2); only USGS is browser-direct | Owner |
| Group E (ARSC maps, Bucurestiul Meu, FreeCam, CesiumJS, deck.gl, the God's Eye repository, TeleGeography cable map) | References, not sources (TeleGeography is CC BY-NC-SA; licence unread) | None |
| App-design items (categories hierarchy, difference view, two-source templates) | Not data; not audited here | See `ai_docs` |

## 2. The next six candidates

Pages read on 2026-12-05 with one request at a time per host and a generic User-Agent naming Locatrix. The licence is the
one the publisher's data.gov.ro dataset page and CKAN record show; the portal's own licence page
(`https://data.gov.ro/pages/licence`, read the same day) says the portal "a integrat Licenta pentru o Guvernare
Deschisa - OGL ROU 1.0", that SGG recommends CC BY 4.0 since July 2020, and (law 179/2022, art. 11) that
"Seturile de date publicate anterior sub licenta OGL-ROU 1.0 raman in continuare sub aceasta licenta". Its CC BY 4.0
summary says "Adaptezi ... cu orice scop, chiar si comercial". The OGL-ROU-1.0 text itself was not read (not found on the pages read); the catalog already records it as commercial use allowed. Locatrix is non-commercial for now, so
neither question blocks any row.

### Candidate 1: more TEMPO culture and education tables (best value for effort)

- Tables: ART101B libraries by category, SCL101C education units by level, ART112A spectators at performances
  (also ART103B institutions, SCL106B/107B/109B equipment).
- Publisher: INS. Licence page: `https://insse.ro/cms/en/content/re-use-ess-statistics` (checked 2026-12-05). Quote: "NSI
  Romania can allow the re-use of information produced by itself under the general conditions stipulated by the Law
  no.109/2007 and the following conditions: ... the Source of information has to be very precise quoted ... any
  distorsion from the original meaning of data is not allowed". The page states no commercial-use rule and still cites
  law 109/2007 (since replaced by law 179/2022); the owner's legal advice is that INS data is free to reuse with credit,
  commercially too. Same terms as the 60-plus TEMPO tables already built.
- Format and coverage (matrix metadata fetched 2026-12-05 from the TEMPO API, `/tempo-ins/matrix/<code>`): ART101B,
  2 categories x 42 counties + 3,182 localities, 31 years; SCL101C, 13 levels x 3,183 localities, 34 years; ART112A, 105
  localities only, 21 years (a hub map, so sparse).
- Builder: existing spec kind `tempo-locality`; spec files only. Rank-free and no personal data.

### Candidate 2: companies per UAT, counts only (ONRC)

- Dataset: `https://data.gov.ro/dataset/firme-04-11-2026`, Oficiul National al Registrului Comertului, modified
  2026-11-06. Page says licence "Creative Commons Attribution 4.0" (`CC-BY-4.0`,
  `https://creativecommons.org/licenses/by/4.0/`). Commercial use: allowed by CC BY 4.0.
- Format: CSV, `^` separator. `OD_FIRME.CSV` 696,515,538 bytes (address: county, locality; CUI, registration date, legal
  form), `OD_STARE_FIRMA.CSV` 92 MB (status), `OD_CAEN_AUTORIZAT.CSV` 439 MB (activity). A new package roughly each
  month; older ones are separate packages (not counted).
- Coverage: the whole register (all legal forms); level is the locality as text, so a UAT needs the shared name to
  SIRUTA matcher with unmatched counts reported. Years: the current register, plus registration dates for a time series
  of new firms.
- Builder: new code (stream a 700 MB CSV, count per UAT by status and CAEN section, reuse the matcher from
  `SeapContractsBuilder`) plus a spec. Never read `OD_REPREZENTANTI_*` (336 MB, names of persons, ADR-0048); and
  `OD_FIRME` has no personal fields we would keep. No money indicator, so no `MoneyBasis`.

### Candidate 3: social assistance (VMG) beneficiaries per county, 2018-2023

- Dataset: `https://data.gov.ro/dataset/vmg`, Agentia Nationala pentru Plati si Inspectie Sociala, modified 2025-07-24.
  Licence `OGL-ROU-1.0` (page badge and CKAN record, `https://data.gov.ro/pages/licence`). Commercial use: allowed per
  the catalog's record for OGL-ROU-1.0 (full text unread).
- Format: 72 monthly files, 01/2018 to 12/2023, CSV or TXT, Latin-2 encoding with broken characters in the header, 42
  county rows each (inventory 4.3, columns: county, population, paid beneficiaries, suspended, total paid, average paid).
- Coverage: county, monthly, 2018-2023 (no 2024 file yet).
- Builder: new code (a small multi-file CSV reader, like `CountySeries`) plus a spec; the paid amounts are money, so
  each needs `MoneyBasis` (lei, current prices, nominal). Income support is a sensitive topic: neutral colours, no rank.

### Candidate 4: wastewater agglomerations (Directive 91/271) as an overlay

- Dataset: `https://data.gov.ro/dataset/raportare-directiva-91-271-ec`, Administratia Nationala Apele Romane, modified
  2025-05-07. Licence "Creative Commons Attribution 4.0" (`CC-BY-4.0`). Commercial use: allowed by CC BY 4.0.
- Format: 12 CSV resources (UWWTD Art. 15 agglomerations 1.0 MB, treatment plants 0.6 MB, discharge points 0.3 MB; Art.
  17 compliance files). The agglomerations CSV header (read 2026-12-05, first 1.5 KB) has name, NUTS, latitude,
  longitude, load in p.e. (`aggGenerated`), shares with no, primary, secondary and stringent treatment, and the
  reporting period (2017-2018 on the two rows seen).
- Coverage: point per agglomeration for the 2020 report; no time series. The row count was not measured.
- Builder: existing spec kind `point-count` plus an overlay builder like `OsmFacilities`/`FirmsOverlayBuilder` (new code
  for the CSV reader), with a `uat` property from `UatPlacing`. The shares are reported by the operator, so show them as
  "reported".

### Candidate 5: CNAIR road traffic sections (noise-map GPKG) as a line overlay

- Dataset: `https://data.gov.ro/dataset/drumurile-principale-din-romania-din-afara-aglomerarilor-art-7-din-directiva-2002-49-ce`,
  Ministerul Mediului, Apelor si Padurilor (MMAP), modified 2026-03-24, "Creative Commons Attribution 4.0".
  Commercial use: allowed by CC BY 4.0. The page says the data is "versiunea oficiala" for the strategic noise maps,
  stage IV (deadline 30 June 2022), and "se actualizeaza in 2027".
- Format: GeoPackage `MajorRoadSource299_outsideagg.gpkg`, 3,715,072 bytes, plus WMS and ATOM. Roads are those of CNAIR,
  Timis county council, Bihor county council and Voluntari (not CNAIR alone).
- Coverage: 299 road sections with annual traffic flow and length (research read 2026-12-04, not re-opened); one
  reference year (2022 stage), not a series.
- Builder: existing `GeoPackageReader` (used for the flood zones) and the line overlay path (`ro-rivers`); a new overlay
  builder, plus length per UAT if the lines are clipped. Label the traffic as "modelled for the noise map".

### Candidate 6: archaeological sites (RAN) as a point overlay

- Dataset: `https://data.gov.ro/dataset/repertoriul-arheologic-national`, Institutul National al Patrimoniului, modified
  2025-11-03. Licence `OGL-ROU-1.0`. Commercial use: as above.
- Format: CSV of 14,936,522 bytes (dated 2014-11-21, a second file 2017-06-07), `|` separated, UTF-8; and an XML of
  71,827,994 bytes (2025-10-14, not opened). The CSV header (read 2026-12-05, first 1.5 KB) has the RAN code, LMI code,
  county, administrative unit, locality, **SIRUTA code**, decimal longitude and latitude, site category and type, dating,
  conservation state, and also "descoperitorul sitului" and "data descoperirii" (discoverer's name and date).
- Coverage: sites with SIRUTA and coordinates; the CSV is a 2014-2017 snapshot, the XML is current. Row count not
  measured.
- Builder: existing `point-count` kind and `InpCounts`-style reader; new code for the CSV or EDM XML. Drop the
  discoverer columns (a person's name, ADR-0048). Show the date of the file, since the CSV is 8-12 years old.

### Left out of the six, and why

CORINE and the ANM grid (C6 raster ADR first), ANRSC and ANPM waste (files not opened), the CESTRIN road programme (no
licence text), ANCOM, ANRE and Urban Atlas (Research 10: licence blank or county only).

## 3. What this note did not check

- OGL-ROU-1.0's own text and its commercial-use clause (not found on the pages read; the catalog's record says allowed).
- Row counts for the 91/271, RAN and CNAIR files (only headers and sizes were read).
- The `representation` artifact and the correlation templates were not audited line by line; "built" rows for them come
  from the catalog and the folder listing.
- Whether the six candidate files still hold the figures research saw on 2026-12-04; the metadata (sizes, dates) was
  re-read on 2026-12-05.
