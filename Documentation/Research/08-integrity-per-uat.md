# Research 08: crime and integrity counts per UAT (and per county), wave 14 agent X, 2026-12-04

Question (owner, 2026-12-04, wave 13 question 1): is there any open source of crime or integrity counts **per UAT**, or
per county as a fallback? Safeguards the owner set: counts only (no names, case numbers, links to cases or accusations);
indictments, convictions and offences solved never mixed; never laid over or templated with the mayor's party; tiny
counts are not suppressed. Every link below was opened on 2026-12-04 with curl, the data.gov.ro CKAN API (no key), the
INS TEMPO and Eurostat APIs, or WebFetch. No code was written and no pipeline run. Samples are in the session scratchpad
(not kept in the repo).

## Short answer
**Nothing per UAT exists as open data.** The finest open level is the **county** (INS TEMPO, Eurostat NUTS 3). The courts'
portal, DNA, ANI and the Court of Accounts publish per named person, case or institution, or only as all-rights-reserved
reports; none of them is a place-level count. IGPR's open files on data.gov.ro are national only.

## Sources
Columns: link status, what is counted, per which place, years, format, licence (quoted), reuse, mapping to UATs, risk of
identifying people. "Verdict": **use** / **maybe** / **no**.

| # | Source and URL | Link | What is counted | Place | Years | Format | Licence (quoted) and reuse | Maps to UATs | People risk | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | INS TEMPO `JUS107B` Rata infracționalității, `http://statistici.insse.ro:8077/tempo-ins/matrix/JUS107B` | 200 (API) | offences **per 100,000 inhabitants** (INS; the matrix name says "infracționalității", unit "Număr infracțiuni la 100000 locuitori") | 56 rows: total, 4 macro-regions, 8 regions, 42 counties (incl. București) | 1990–2025, updated 2026-10-01 | JSON/pivot | TEMPO catalogue entry on data.gov.ro is "Creative Commons Attribution 4.0" (see Research 06 and `01-data-sources.md`); that the licence covers every matrix is still "to confirm" (Research 06 question 6) | county name match, as for the TEMPO tables already built | none (aggregates) | **use** (county) |
| 2 | TEMPO `JUS104C` persoane condamnate definitiv, county | 200 | persons **convicted by final judgment** (INS says "pe macroregiuni, regiuni de dezvoltare și județe"; whether residence of the person or seat of the court is **not stated in the metadata**) | 56 rows as above | 1990–2025, updated 2026-10-19 | JSON/pivot | as row 1 | county | none | **use** (county), label "convicted", never beside offences |
| 3 | TEMPO `JUS107A` rata criminalității | 200 | convicted persons per 100,000 inhabitants (unit "Număr de persoane condamnate definitiv la 100000 locuitori") | 56 rows | 1990–2025, 2026-10-19 | JSON/pivot | as row 1 | county | none | **use** (county); same family as row 2 |
| 4 | TEMPO `JUS109A` infracțiuni soluționate de poliție și declinate Parchetului | 200 | offences **solved by the police or referred to the Prosecutor's Office** | 56 rows | 1990–2025, 2026-09-28 | JSON/pivot | as row 1 | county | none | **use** (county), label "offences solved" |
| 5 | TEMPO `TFT0522` victims of domestic violence per 100,000, by sex | 200 | victims per 100,000 (SDG-style target table) | 55 rows (county) | 2014–2025, 2026-09-25 | JSON/pivot | as row 1 | county | none | **use** (county) |
| 6 | TEMPO `JUS104D`, `JUS104G`, `JUS109B` (by offence category), `TSZ1682`, `TSM1653`, `ZEC1631`, `ZBR0531` | 200 | by category of offence | **national only** (`JUS104D` 34 categories, 1990–2025; `ZBR0531` 2008–2020, last update 2021-12-22) | various | JSON/pivot | as row 1 | none | none | **no** for places; national context only |
| 7 | Eurostat `crim_gen_reg` Police-recorded offences by NUTS 3 region `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/crim_gen_reg?format=JSON` | 200 | police-recorded offences ("the police-recorded offence, means reported criminal act"), ICCS types: intentional homicide, assault, robbery, burglary, burglary of private residential premises, theft, theft of a motorised land vehicle; units NR and per 100,000 | 42 counties + București (RO labelled with the NUTS 3 names, 55 RO rows incl. higher levels); sample: homicide NR Bihor (RO111) 6 in 2022, 5 in 2024; București 5 and 14 | 2008–2024 in the dataset; the ESMS says Romania reports all seven types **from 2015** (theft definition changed 2019, series break); updated 2026-06-29 | SDMX JSON/CSV | Eurostat copyright notice: "Reuse of statistical data, metadata, publications, and other dissemination tools published on this website … for commercial or non-commercial purposes is authorised provided the source is acknowledged." (`https://ec.europa.eu/eurostat/web/main/help/copyright-notice`). Source of Romanian data per ESMS: "General Inspectorate of Romanian Police within the Ministry of Internal Affairs." | county (NUTS 3 code RO111…RO424, RO321 = București) | none | **use** (county), by offence type; best "what kind" breakdown found |
| 8 | IGPR on data.gov.ro, `https://data.gov.ro/organization/inspectoratul-general-al-politiei-romane` (20 packages): "Statistica principalelor activități desfășurate de Poliția Română" 2017–2023 (e.g. `…-in-anul-2023`, XLS 44 KB), contravention statistics 2017–2022 (XLSX 13 KB, monthly), domestic violence 2024 (XLS 85 KB), protection orders 2024 and provisional orders 2024 (XLS 73 KB) | 200 (downloaded all five) | main police activities; contraventions found (incl. warnings), by month, with value in thousand RON; offences and persons under Law 217/2003 | **national only**: no county or place names found in the cell strings of any of the files | 2017–2024 | XLS/XLSX | CKAN `license_title` "Creative Commons Attribution 4.0" (2019 activity package: "Other (Public Domain)"); `https://data.gov.ro/ro/pages/licence`: CC BY 4.0 lets you "adapt … for any purpose, even commercial", attribution required | none (national) | none | **no** for places (national context only) |
| 9 | MAI old police results on data.gov.ro: `date-statistice-privind-rezultatele-activitatilor-politiei-romane-in-anul-2009`, `…-2012`, `…-intervalul-2010-2011` | 200 (package page); the `.xls` links served an HTML page (not a spreadsheet), not opened further | police results | not verified | 2009–2012 | XLS (broken download) | "OGL-ROU-1.0" (CKAN) | not verified | none | **no** (dated, file not readable) |
| 10 | ANP (prisons) data.gov.ro, e.g. `situatia-privind-infractiunile-savarsite-la-data-de-30-iunie-2016`, capacity of units | 200 (list only) | offences committed by persons deprived of liberty; capacity of prison units | prison unit | 2016–2020 | not opened | CC BY 4.0 / OGL-ROU-1.0 per package | none (a prison is not a UAT) | none | **no** |
| 11 | MJ court statistics, `https://data.gov.ro/dataset/rapoarte-statistice-01-01-2024-31-12-2024` (12 XLSX; also 2016–2023 packages) | 200 (downloaded all 12) | cases and persons convicted by offence (corruption L78/2000, bribery, influence peddling, conflict of interest art. 301 NCP, abuse of office, electoral fraud L3/2000, rape, homicide) | files 1, 4–9: **national by court tier** (judecătorie / tribunal / curte de apel); files 10–12: legal-aid cases **per named court** (132 judecătorii, 36 tribunale, 13 curți de apel); file 3 (public-interest information, Law 544): per court (68 court rows) | 2000/2013–2024 | XLSX | CKAN: "Creative Commons Attribution 4.0" (2020–2024 packages), "OGL-ROU-1.0" (2016–2019) | a court area is not a UAT (a judecătorie covers many UATs, no list in the file) | none | **maybe**: national context only; per-court files are not criminal counts |
| 12 | Courts' portal `https://portal.just.ro` | **403** to curl and WebFetch, also `/SitePages/*` and `https://www.just.ro` | case files (by party name; per a third-party listing the service is SOAP, searchable by name, capped at 1,000 results a query: vendor claim, not official) | per case and person | live | web / SOAP | **not verified** (terms page unreachable; an old article says free web-service access with the source credited: not official text) | none: no place field, no aggregates, searched by name | **very high**: every row names a party | **no** (never) |
| 13 | DNA `https://www.dna.ro/results.xhtml` (activity reports 2003–2026 archive; 2025 report `bilant_activitate.xhtml?id=62`; "Hotărâri definitive" `https://www.dna.ro/hotarari_definitive.xhtml`) | 200 | annual report: cases, indictments, defendants by territorial service (prose in a 261-page PDF per Research 07); "Hotărâri definitive": a list of final rulings by court, each linking to a press release; the page says the list "does not include all final convictions" | territorial service (several counties) / per ruling | 2003–2026 | PDF / HTML | footer: "2005-2026 Direcția Națională Anticorupție - Toate drepturile rezervate"; no reuse text found | none | **high** (rulings name people and cases) | **no** |
| 14 | ANI `https://integritate.eu` (reports `/resurse/rapoarte/`) and terms `https://integritate.eu/conditii-de-utilizare-2/` | 200 | solved files by function (mayor, councillor…), PREVENT warnings; incident map is an image | national; county only as a picture | 2008–2025 | PDF | terms page: no reuse or copyright clause (only the cookie/personal-data statement "nu utilizează module cookie pentru a culege, a prelucra, a difuza sau a înregistra date cu caracter personal"); licence not stated | none | **high** (a count of ANI files per UAT is about the one mayor) | **no** |
| 15 | Curtea de Conturi `https://www.curteadeconturi.ro` and county chambers' "Raport privind finanțele publice locale" | **403** to curl; per-UAT audit reports found only as PDFs on third-party sites (press) | audit findings: irregularities and damages (prejudicii) in lei, per audited entity; county syntheses (e.g. Alba 2024: 40.8 m lei, per press) | per audited institution (= UAT) and county | yearly | PDF | **not verified** (site blocked) | by name only | **high** (per-UAT findings are about named officials and are findings, not counts of one kind) | **no** (owner/browser check before any use) |
| 16 | PICCJ reports `https://www.mpublic.ro/index.php/ro/activitate/raport-de-activitate` | 200 (Research 07) | yearly activity reports | national | 2011–2025 | PDF | "© 2026 PICCJ." | none | medium | **no** |
| 17 | ANES domestic violence statistics, e.g. `https://data.gov.ro/dataset/an-2024-date-statistice-violenta-domestica-anes-xlsx` (2021–2024 packages) | 200 (downloaded 2024) | victims of domestic violence and aggressors **receiving social services**, adults/minors, by residence (urban/rural), services (from DGASPC reports) | **county** ("Denumire județ", "Abreviere județ"; ~138 cell strings, one sheet) | 2021–2024 | XLSX 30 KB | CKAN: "Creative Commons Attribution 4.0" | county name | none | **maybe**: a count of people served by social services, not of offences; label so |
| 18 | County police inspectorate annual "raport de eficiență" to the county council, e.g. Bacău 2024 (`https://www.csjbacau.ro/dm_cj/portalweb.nsf/…/2025 Raport eficienta activitate politie judetul Bacau in anul 2024.pdf`) | 200 (6-page PDF downloaded; text streams use embedded font encoding and **could not be read**) | per a search summary: offences recorded in the county (Bacău 2024: 13,030, −5.9 %) | county; whether any table is per municipality or per police station is **not verified** | yearly | PDF on county-council sites, one per county, no common format | not stated | unknown | low if aggregate | **maybe** (this is the only route that could reach below county; each report would need reading by hand) |
| 19 | OpenTender Romania (red flags per buyer), `https://data.open-contracting.org/en/publication/75` | 200 (Research 07) | procurement risk flags | per buyer | 2007–2024 | JSON/CSV | "Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International" | by buyer name | none | **no**: not crime or integrity counts, and NC/SA |

## What it means for wave 15
- **Per UAT: no source.** A per-UAT count of offences, indictments, convictions, ANI files or audit findings cannot be built
  from open data today. Do not derive one (for example by sharing a county figure out to its UATs): it would be an invented
  value for the UAT (non-negotiable 1).
- **Per county: five open yearly series, all INS or Eurostat, no names:** `JUS107B` offences per 100,000, `JUS107A`
  convicted per 100,000, `JUS104C` convicted persons (count), `JUS109A` offences solved, plus Eurostat `crim_gen_reg`
  by offence type (7 types, 2015–2024) and `TFT0522` domestic-violence victims. Each is one indicator, in its own
  family, labelled for what the source records ("offences recorded by the police", "persons convicted by final judgment",
  "offences solved by the police or referred to the Prosecutor's Office"). Never a ratio between families, never
  an index, no colour direction (counts and rates are not better or worse; ADR-0015).
- **How the UAT page can still say something true:** show the county series on the UAT page as "County of X" with
  the county's value and a plain note that the source does not publish below county. This is the owner's call: it is
  the county's number, not the UAT's.

### Recommendation (wave 15, small)
1. Build the five TEMPO matrices as a county dataset (`nuts3` level, years 1990–2025 where `FirstYear` allows) through the
   existing TEMPO builder; add Eurostat `crim_gen_reg` as a county dataset (new small builder; the SDMX JSON is
   ~8 KB per request for a handful of counties, so one request per type is enough). Attribute: "NIS Romania" and
   "Eurostat" per their notices. First resolve Research 06 question 6 for TEMPO.
2. Owner decision: does a UAT page show the county value (labelled)? If yes, the overlay or indicator lives on the
   county level and the UAT page links to it; it does not live in the UAT table.
3. To reach below county the only lawful route is a request under Law 544/2001 to IGPR/IPJ for offences recorded per
   locality or police station area, aggregated, no names; owner action, answer unknown, result would be a one-off file
   with the licence the answer gives. Not verified that such a breakdown exists.
4. Keep DNA, ANI, the courts' portal and the Court of Accounts out (rows 12–15). The country-level MJ and IGPR files
   (rows 8, 11) can be national context lines later; they are not per place.

## Not verified
- Whether `JUS104C` counts convicted persons by the county of the court or of the person's residence (metadata silent);
  `JUS107A`, `JUS107B` and `JUS109A` units were read from the metadata, values were not checked against INS publications.
- TEMPO values themselves (only matrix metadata and dimensions were read); Eurostat values beyond the Bihor and București
  homicide sample; whether all 42 counties have all seven offence types in 2015–2024.
- Licence of the whole TEMPO catalogue (Research 06 question 6 still open).
- `portal.just.ro`, `www.just.ro`, `www.curteadeconturi.ro` (403 to automated clients); `politiaromana.ro` (its TLS
  certificate did not verify with the system store and I did not bypass it); CSM statistics page (403, Research 07).
- The old MAI police-results XLS files (2009–2012: the download returned HTML), ANP offence files, the ANES 2021–2023
  packages, and whether the 2019–2023 IGPR activity XLS files have a county sheet (the 2023 and 2024 files and the
  contravention file showed none in their cell strings; sheet names were not listed).
- Whether county police reports (row 18) have sub-county tables; the Bacău PDF text could not be decoded here.
- MJ file 3 (Law 544 cases per court): rows read, columns not checked.
