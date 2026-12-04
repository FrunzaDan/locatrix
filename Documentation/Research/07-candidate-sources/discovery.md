# Discovery: Romanian public data not on the owner's list (checked 2026-12-04)

Scope: sources that would add values per UAT or county (group A) or points and areas (group B), beyond the owner's
list in `Documentation/Research/07-candidate-sources-owner-2026-12-04.md`. All checks were made on 2026-12-04 with
`curl`, the data.gov.ro CKAN API and the INS TEMPO API. "Built" means the dataset is already in
`src/UI/public/data/build-inputs.json` (34 TEMPO matrices) or `catalog.json` (124 datasets). Downloaded samples are in
`(session scratchpad, not kept)/discovery/dl/`.

**Mistake to report:** a suffix range request (`curl -r -65536`) to data.gov.ro was ignored by the server: it answered
`200` with `Content-Range: bytes 0-1032466608/1032466609` and sent the whole file. Two APIA zips (1.0 GB and 1.6 GB)
were downloaded by accident. I deleted them at once and did not keep them; I did read their zip directories. Do not
rely on suffix ranges at data.gov.ro. An explicit `bytes=N-M` range was not tested.

## 1. Top data.gov.ro organisations for per-place data

Method: `package_search?q=<term>&rows=1000` for UAT, localitati, localitate, judete, siruta, comune, "unitati
administrativ teritoriale", "pe judete", municipii, orase. I took the union of the matches (516 distinct packages) and
counted per organisation. Facets were used as a cross-check
(`https://data.gov.ro/api/3/action/package_search?q=UAT&rows=0&facet.field=["organization"]`). Note that "judet" and
"judete" return the same 391 packages, because of stemming.

| # | Organisation (CKAN name) | Packages matched | Per-UAT? (what was seen) |
|---|---|---|---|
| 1 | ANOFM (`agentia-nationala-pentru-ocuparea-fortei-de-munca`) | 166 | County only (already built) |
| 2 | MDLPA (`mdrap`) | 68 | Yes: budget execution per UAT (built for 2024), Anghel Saligny and PNDL payments per UAT, PNRR EV chargers per UAT |
| 3 | Ministry of Finance (`mfp`) | 65 | Street lists per county (≈40 packages); ANAF company identification data (locality and county per CUI) |
| 4 | ONRC (`onrc`) | 47 | Companies by address (already noted, M2) |
| 5 | ANCPI (`ancpi`) | 44 (90 in total) | **Yes, with SIRUTA**: cadastre volume per UAT every month, 2016–2024 |
| 6 | INS (`institutul-national-de-statistica`) | 20 | SIRUTA lists (built); tourism and trade mostly national |
| 7 | DEPABD (`directia-evidenta-persoanelor-admin-baze-de-date`) | 17 | County, 2016–2018, OGL (TEMPO covers this better) |
| 8 | Ministry of Health (`ms`) | 14 | County (partly built) |
| 9 | Compania de Apă Someș | 8 | Localities served (regional only) |
| 10 | Ministry of Education (`ministerul-educatiei`) | 7 | Per school → UAT (built) |

On the term "UAT" alone the leaders are ANCPI (30), MDLPA (8), **APIA (5: LPIS layers with SIRUTA)**, INS (3), AEP (1).

## 2. Sources

Licence quotes for data.gov.ro packages are the CKAN `license_id` value from `package_show?id=<name>`.

### A. Elections: AEP (prezenta.roaep.ro, roaep.ro, data.gov.ro)
| Field | Finding |
|---|---|
| Link | https://prezenta.roaep.ro/ → 200 (a Nuxt app; the current entry page is `/referendum08112026/`); https://www.roaep.ro/ → 200 (a Google Sites page) |
| Data | Turnout per polling station: `https://prezenta.roaep.ro/<election>/data/csv/simpv/presence_now.csv`. Seen for `prezidentiale18052025` (11.0 MB) and `locale09062024v2`. Columns: `Judet,UAT,Localitate,Siruta,"Nr sectie de votare",…,"Înscriși pe liste permanente",LP,LS,LSC,UM,LT`, plus voters by sex and age (18-24 … 65+, and single years of age). Final results: `…/data/csv/sicpv/pv_final_cntry_p.csv` for the 2024 locals (`county_nce,county_name,…,a,a1…,"<party>-voturi"`). For the presidential and parliamentary elections the guessed file names returned the HTML app, so their result file names were not verified |
| Years | `https://prezenta.roaep.ro/history/data/json/elections.json` lists 33 elections from 2019-05-26 (European) to 2026-11-08 (a local referendum): presidential 2019, 2024 and 2025, parliamentary 2020 and 2024, locals 2020, 2024 and partial locals, European 2019 and 2024. The 2019 European path answered with HTML (different layout) |
| Level, ids | Polling station → **SIRUTA of the UAT** (e.g. `1017` = Alba Iulia) |
| data.gov.ro | AEP packages: elections 2009–2016 are `uk-ogl` (OGL-ROU-1.0); `alegeri-pentru-autoritatile-administratiei-publice-locale-2020` and the 2020 parliamentary package are `CC-BY-4.0`. The 2020 locals file per polling station is a 106 MB CSV |
| Cadence | After each election |
| Licence | **prezenta.roaep.ro: no licence or terms text found** (the HTML has none; roaep.ro has none on its home page). data.gov.ro copies: as above |
| Group / verdict | A. **use** (turnout per UAT; 2009–2020 from data.gov.ro under a stated licence, 2024–2025 from prezenta only after the licence is settled). Earlier decision in `05-gods-eye.md`: turnout only, no party choropleth without an owner decision |

### A. Cadastre progress: ANCPI on data.gov.ro
| Field | Finding |
|---|---|
| Link | data.gov.ro organisation `ancpi` (90 packages) → 200. https://www.ancpi.ro/ → 200; it links one PDF, `statistici/H3-Lucrari-de-inregistrare-sistematica-a-imobilelor-la-nivel-de-UAT.pdf` (5.6 MB; contents not read: no PDF renderer here). `https://www.ancpi.ro/statistici/` and `/pnccf/` → 404 |
| Data | `volumul-datelor-imobilelor-gestionate-la-nivel-de-uat-*` (14 packages). Columns (2024-01 XLSX, 6,372 rows): `SIRUTA, JUDET, UAT, TIP_PROPRIETATE (intravilan/extravilan), NUMAR_IMOBILE_TEREN, SUPRAFATA_CADASTRATA_HA, SUPRAFATA_UAT_HA, NR_APARTAMENTE`. Package note: *"Conține datele referitoare la suprafața fiecărui UAT și la suprafața totală a imobilelor înregistrate în acel UAT. Interval de actualizare lunar."* Related county-level series, monthly: `dinamica-suprafetelor-inregistrate-*` (registered area, urban/rural), `dinamica-vanzarilor-de-imobile-*` (property sales), `dinamica-ipotecilor-*` (mortgages), `dinamica-cererilor-*` (applications) |
| Years | Monthly from 2016-02 to **2024-01** (the last resource; the packages were last modified 2024-02-21). Some months are missing |
| Level, ids | **UAT with SIRUTA** (cadastred share = registered area / UAT area, number of properties, apartments); county for sales and mortgages |
| Licence | 2016–2018 `uk-ogl`; 2019–2024 `CC-BY-4.0` |
| Group / verdict | A. **use**: the share of each UAT that is cadastred, 2016–2024, plus property sales per county. Newer data (2024–2026) was not found in machine-readable form (only press figures and the H3 PDF) |

### A. Agriculture: APIA LPIS (data.gov.ro), AFIR/APIA payments, TEMPO
| Field | Finding |
|---|---|
| Link | data.gov.ro organisation `agentia-de-plati-si-interventie-pentru-agricultura` → 200; https://apia.org.ro/ → 200; https://plati.afir.info/ → 200 (redirects to `/Plati/AfisareListaPlati`); https://lpis.apia.org.ro/ → no answer |
| Data | `cat_fol_apia_2025` and `cat_fol_apia_2026` (land-use category TA/PP/CP; zip 1.03 GB: dbf 2.86 GB uncompressed / 55 MB compressed; ≈2.17 M polygons from the shx size). `parcele_de_referinta_blocuri_fizice_apia_2025` and `…_2026` (physical blocks, 1.03 GB). `parcele_agricole_agionline_apia_2025` (declared parcels, 1.6 GB; ≈5.7 M parcels). Package note: *"stratul va conține exclusiv următoarele câmpuri: blocul fizic, luid-ul, categoria de folosinţă…, judeţul, denumirea unității administrativ-teritoriale (UAT), suprafața determinata, perimetrul determinat, codul SIRUTA."* |
| Level, ids | **SIRUTA on every polygon**: arable, pasture and permanent-crop hectares per UAT can be summed from the DBF alone, without reading any geometry |
| Payments | plati.afir.info: *"NUMĂR DE ÎNREGISTRĂRI 3126691"*, financial years 2024 and 2025, FEGA and FEADR, beneficiary name and **LOCALITATEA** (a name, not SIRUTA), an "Exportă rezultatul" button (not used: it is a form). It contains personal names, so only sums per locality could be published. No licence text seen |
| TEMPO | Per locality but stale: AGR108B and AGR109B (crops) and AGR201B (livestock) cover 1990–2003 only. AGR101B (land fund by use, including forest) is already built |
| Licence | LPIS: `CC-BY-4.0` (published 2026-11-17/20) |
| Group / verdict | LPIS: A. **use** (farmland by category per UAT, 2025–2026; the files are large). AFIR payments: A. **maybe** (no licence; name matching; GDPR). TEMPO AGR: **no** (ends in 2003) |

### A. Forests: IFN, SUMAL, TEMPO
| Field | Finding |
|---|---|
| IFN | https://roifn.ro/ → 200 (→ `/site/`). The cycle I (2008–2012), II (2013–2018) and III (2020–2025) results pages show no files and no breakdown below the national level (the cycle III page only showed "Se incarca…"). Footer: *"Toate drepturile rezervate."* **no** |
| SUMAL / Inspectorul Pădurii | https://inspectorulpadurii.ro/ → 200. Timber transport checks (live); no bulk download found (not verified further). D, **no** |
| TEMPO | AGR301A: forest fund per county by forest species, 1990–2025 (updated 2026-08-05). AGR306A: wood harvested per county, 1990–2025. Neither is built. Forest per UAT already comes from AGR101B (built). A, **use** (county) |

### A. Crime and safety: IGPR, IGSU, MJ, TEMPO
| Field | Finding |
|---|---|
| IGPR on data.gov.ro | 20 packages (`inspectoratul-general-al-politiei-romane`). `DATE_INTERNET_2023.xls` (44 KB) has offence categories but no county names: **national only**. Licences `CC-BY-4.0`, one `other-pd`. https://politiaromana.ro/ro/informatii-publice/statistici → 404 |
| IGSU | `interventii-in-situatii-de-urgenta-in-2021/2022` (`CC-BY-4.0`): national, by type of intervention. **no** |
| MJ | `rapoarte-statistice-*` 2017–2024: court statistics, not per place (not opened). **no** |
| TEMPO (not built) | JUS107B crime rate per 100,000 per county, 1990–2025; JUS109A offences solved by police; JUS104C people convicted per county; TRN104F road accidents with injuries per county, 1999–2025. A, **use** (county) |

### A/B. Tourism capacity: SITUR (Ministry of Economy, Entrepreneurship and Tourism) and TEMPO
| Field | Finding |
|---|---|
| Link | https://turism.gov.ro/web/autorizare-turism/ → 200 → "Structuri autorizate" → https://se.situr.gov.ro/OpenData/OpenDataMain → 200 |
| Data | `https://se.situr.gov.ro/OpenData/ExportToExcel?type=listaCazari`: a plain GET returns an XLSX of 3.9 MB, *"actualizată la 04.12.2026"*, **32,346 classified accommodation units**. Columns: `Tip unitate, Nume unitate, Tip categorie, Număr spații, Număr locuri, Alte detalii adresă, Tip localitate, Localitate componentă, Localitate, Județ, Email, Web, Tip Operator Economic, Operator Economic, Număr Înregistrare, Cod Unic Înregistrare, Număr autorizație, Dată emitere autorizație`. Locality filled in 32,285 rows, places in 32,303, CUI in 24,924. Further lists: restaurants and similar, ski slopes, resorts and agencies, plus the units that were struck off ("radiate") or withdrawn ("retrase"). The HTML list has a map with coordinates in its markup (63,154 numbers; their quality was not checked) |
| Level, ids | Locality *names* (village + commune) → SIRUTA by name matching. No SIRUTA |
| Cadence | Daily ("Ultimul update: 04.12.2026") |
| Licence | **No licence or terms text found** on the list pages. The list has emails and names of sole traders: publish counts only |
| TEMPO (not built) | TUR101C (units) and TUR102C (existing places) per locality (1,701 localities), 1990–2026; TUR103D (places in use). TUR104E and TUR105E are built |
| Group / verdict | TEMPO: A, **use** (official, per UAT). SITUR: A/B, **maybe** (current, includes closures; no licence) |

### A. Building permits, public transport, energy, other TEMPO per UAT (not built)
| Matrix | Content | Years (TEMPO metadata) | Verdict |
|---|---|---|---|
| LOC108B | Building permits per UAT by building type (number and m² of useful floor area), 3,173 localities | 2002–2025 (updated 2026-04-01) | **use** |
| SOM101E / SOM101F | Registered unemployed per UAT, by sex; share of the labour force | 2010 → **2026-09** (monthly) | **use**: today unemployment is built per county only (ANOFM) |
| GOS112B | Local public transport vehicles (trams, buses, trolleybuses), 222 localities | 1990–2025 | **use** |
| SCL101C, SCL104D, SCL105B–SCL112B | School units, teachers, classrooms, labs, gyms, workshops, sports grounds, pools, PCs per UAT | 1992/1993–2025 | **use** |
| ART113A | Museum visitors per locality (531) | 2005–2025 | maybe |
| ART104A, ART101B | Museums, libraries | to 2017 | no (stale) |
| GOS111A, SAN103B | Wastewater plants, crèches | to 2004; 2013 only | no |

Energy use per UAT: apart from heat (GOS109A) and gas (GOS118A), both built, **no electricity consumption per UAT was
found**. ANRE prosumers: the press reports monthly figures per county (e.g. Ilfov 21,647 at 31.08.2026), but the only
official file found is https://anre.ro/wp-content/uploads/2023/08/Anexa-situatie-prosumatori-30.06.2023.pdf (a PDF,
not read). maybe.

### A. Public money not on the public-money list (MDLPA, ANPIS)
| Package (org) | Data | Level, ids | Years | Licence | Verdict |
|---|---|---|---|---|---|
| `plati-anghel-saligny-*` (mdrap, 51 packages) | Payment lists: sheets `INFRASTRUCTURA` and `GAZE`, with `Judet, UAT, Denumirea obiectivului, Categorie investiții, Valoarea totala…, Valoarea de la bugetul de stat…, Valoarea solicitata ptr decontare, Progres %` | UAT *names* + county | 2023–2024 monthly snapshots | `CC-BY-4.0` | A, **use** (investment per UAT) |
| `plati-pndl-*` (mdrap, 102 matches) | PNDL payments | UAT (not opened) | 2019–2021 | `uk-ogl` / `CC-BY-4.0` | maybe |
| `statii-reincarcare-vehicule-electrice-finantate-prin-pnrr` (mdrap) | EV charging stations per beneficiary UAT: `Beneficiar, Județ, Statii` (2,392 rows) | UAT names | 2024-07 | `CC-BY-4.0` | A, **use** (beside OSM EV charging) |
| `raport-privind-ajutorul-social-venitul-minim-garantat` (ANPIS) | Minimum inclusion income (VMI): `JUDET;BENEFICIARI PLATITI;SUMA PLATITA` | County (Latin-1 encoding damage: `ARGE?`) | Monthly 2024 (22 files) | `uk-ogl` | A, **use** (county) |

### A. Companies per UAT: ANAF data published by the Ministry of Finance (overlaps with the public-money area)
| Field | Finding |
|---|---|
| Data | `date_de_identificare_platitori_actualizate_iunie_2026` (`CC-BY-4.0`): 2 × ~435 MB `^`-separated files, with `COD_FISCAL, DENUMIRE, TIP_UNITATE, LOCALITATE, …, STARE, JUDET, …`. The encoding is not UTF-8 (diacritics lost). `situatii_financiare_2008…2025`: indicators per CUI from the annual accounts, including `i13` net turnover and `i20` average number of employees (`WEB_UU_AN2024.txt`, 77 MB) |
| Join | CUI → LOCALITATE + JUDET (names) → SIRUTA. This also gives the **CUI → UAT bridge** that procurement and EU-funds data need |
| Licence | Identification data and 2019–2025 accounts: `CC-BY-4.0`; 2008–2018 accounts: `uk-ogl` |
| Group / verdict | A, **use** (M2 because of file size): active companies, turnover and employees per UAT |

### B. Points and areas
| Source | Data | Licence | Verdict |
|---|---|---|---|
| ANAR `hidrografie` (data.gov.ro, modified 2026-09-16) | SHP: river basins (2.6 MB), sub-basins (16 MB), dikes, natural lakes, reservoirs, dams, springs and confluences, rivers (160 MB) | `CC-BY-4.0` | B, **use** (rivers, lakes and dams overlay; river length per UAT). https://rowater.ro/ → 200 |
| ANAR `directiva-inundatii-2007-60-ce-ciclul-ii` | Descriptive XML of the areas with significant flood risk (APSFR), per basin, 2019 | `CC-BY-4.0` | maybe (geometry not verified; IGSU flood zones are already built) |
| ANPM `lista-instalatiilor-ippc` | Industrial installations under IPPC with address, locality and county | `uk-ogl` | B, maybe (2016–2021; no coordinates seen: geocoding needed) |
| INP `wiki-loves-monuments-ro-2011/2012` | 3,361 monuments (XML, 31 MB) | `uk-ogl` | no (a contest subset). The full list of historic monuments (patrimoniu.ro → 200) was not checked |

## 3. Recommendations (top 3)
1. **TEMPO per-UAT matrices not built yet** (LOC108B building permits, SOM101E unemployment per UAT every month,
   GOS112B public transport, TUR101C/TUR102C tourism capacity, SCL school infrastructure; at county level JUS107B
   crime and TRN104F road accidents). The source, its licence and `TempoLocalityBuilder` already exist, so this is the
   cheapest gain. First step: add a spec for LOC108B and SOM101E (annual average or December) next to
   `Countries/RO/Specs/tourism/ro-tourism-uat.json`.
2. **ANCPI cadastre per UAT** (SIRUTA, 2016–2024, CC BY 4.0 / OGL). First step: a builder for the monthly XLSX/CSV
   files (`volumul-datelor-imobilelor-gestionate-la-nivel-de-uat-*`) that publishes the cadastred share of each UAT for
   the January of each year. Report the missing months.
3. **Election turnout per UAT** (AEP, SIRUTA per polling station). First step: build 2009–2020 from the data.gov.ro
   packages (stated licences). For 2024–2025, `presence_now.csv` from prezenta.roaep.ro is ready, but its licence must
   be settled first (no terms found), and the owner must confirm the turnout-only rule.

Next in line: APIA LPIS farmland per UAT (CC BY 4.0, SIRUTA; build-time download of 1 GB), and ANAF companies per UAT
(M2).

## 4. Not verified
- Licence or terms for prezenta.roaep.ro, SITUR, plati.afir.info, and the IFN and ANCPI site PDFs.
- AEP result file names for the presidential, parliamentary and 2019 elections; whether the 2024 presidential first
  round (annulled) is complete.
- ANCPI per-UAT data after 2024-01; the contents of the H3 PDF.
- Whether the APIA DBF really holds a usable SIRUTA in every row (based on the package note only; the files were not
  read).
- The official file location of ANRE prosumers per county after 2023.
- Electricity consumption per UAT (none found); public transport GTFS (left to the transport-infra area).
- The quality of the SITUR map coordinates; whether the IPPC lists have coordinates; the PNDL file layout.
