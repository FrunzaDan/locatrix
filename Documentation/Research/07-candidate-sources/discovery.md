# Discovery: Romanian public data beyond the owner's list (checked 2026-12-04)

Sources that add values per UAT or county, or points and areas. Checked on 2026-12-04 with `curl`, the data.gov.ro CKAN
API and the INS TEMPO API (samples not kept). Licences are the CKAN `license_id` from `package_show` (`uk-ogl` =
OGL-ROU-1.0). Almost everything here is built now; each built source has its `*.source.json`. Not-built items:
[../11-research-07-status.md](../11-research-07-status.md).

Gotcha: data.gov.ro ignored a suffix range request (`curl -r -65536`) and sent a whole 1 GB file. Do not rely on
suffix ranges there.

## Top data.gov.ro organisations for per-place data
Union of `package_search?q=<term>&rows=1000` over UAT, localitati, judete, siruta, comune, municipii, orase (516
packages): ANOFM 166 (county), MDLPA (`mdrap`) 68 (budgets, Saligny, PNDL, PNRR EV chargers per UAT), Ministry of
Finance 65 (street lists, ANAF identification), ONRC 47, ANCPI 44 (cadastre per UAT with SIRUTA), INS 20, DEPABD 17,
Ministry of Health 14, Compania de Apă Someș 8, Ministry of Education 7. On "UAT" alone: ANCPI 30, MDLPA 8, APIA 5 (LPIS
with SIRUTA), INS 3, AEP 1.

## Sources

### Elections: AEP (prezenta.roaep.ro, data.gov.ro)
- Turnout per polling station: `https://prezenta.roaep.ro/<election>/data/csv/simpv/presence_now.csv` (e.g.
  `prezidentiale18052025`, 11.0 MB) with `Judet,UAT,Localitate,Siruta,"Nr sectie de votare",…` and voters by sex and
  age. Final local results: `…/data/csv/sicpv/pv_final_cntry_p.csv`. `…/history/data/json/elections.json` lists 33
  elections from 2019-05-26 to 2026-11-08.
- Polling station → SIRUTA of the UAT (`1017` = Alba Iulia).
- Licence: **prezenta.roaep.ro: none found**. data.gov.ro copies: 2009–2016 `uk-ogl`; locals and parliamentary 2020
  `CC-BY-4.0` (locals 2020 per polling station: 106 MB CSV). Built (`aep-*` sources).

### Cadastre progress: ANCPI
- `volumul-datelor-imobilelor-gestionate-la-nivel-de-uat-*` (14 packages): `SIRUTA, JUDET, UAT, TIP_PROPRIETATE,
  NUMAR_IMOBILE_TEREN, SUPRAFATA_CADASTRATA_HA, SUPRAFATA_UAT_HA, NR_APARTAMENTE` (2024-01: 6,372 rows). Note:
  *"Conține datele referitoare la suprafața fiecărui UAT și la suprafața totală a imobilelor înregistrate în acel UAT.
  Interval de actualizare lunar."* Monthly 2016-02 to 2024-01, some months missing. `uk-ogl` 2016–2018, `CC-BY-4.0`
  2019–2024. The ANCPI site's H3 PDF per UAT was not read. Built (`ro-cadastre-uat`).

### Agriculture: APIA LPIS, AFIR payments
- `cat_fol_apia_2025/2026` (land-use TA/PP/CP; 1.03 GB zip, ≈2.17 M polygons), `parcele_de_referinta_blocuri_fizice_apia_*`
  (1.03 GB), `parcele_agricole_agionline_apia_2025` (1.6 GB, ≈5.7 M parcels). Note: *"stratul va conține exclusiv
  următoarele câmpuri: blocul fizic, luid-ul, categoria de folosinţă…, judeţul, denumirea unității
  administrativ-teritoriale (UAT), suprafața determinata, perimetrul determinat, codul SIRUTA."* SIRUTA on every
  polygon, so hectares per UAT come from the DBF alone. `CC-BY-4.0`. Built (`ro-apia-*`).
- plati.afir.info (3,126,691 payment rows, 2024–2025, beneficiary names and locality names, no licence): not used.
- TEMPO AGR108B/109B/201B end in 2003: no.

### Forests
- IFN (https://roifn.ro/): no files below national level; "Toate drepturile rezervate." SUMAL / inspectorulpadurii.ro:
  no bulk download. No.
- TEMPO AGR301A (forest fund by species) and AGR306A (wood harvested), per county, 1990–2025. Built.

### Crime and safety
- IGPR on data.gov.ro: national only. IGSU interventions 2021/2022: national. TEMPO JUS107B, JUS109A, JUS104C, TRN104F
  per county: built. Details: [../08-integrity-per-uat.md](../08-integrity-per-uat.md).

### Tourism capacity: SITUR (Ministry of Economy, Entrepreneurship and Tourism) and TEMPO
- https://turism.gov.ro/web/autorizare-turism/ → "Structuri autorizate" → https://se.situr.gov.ro/OpenData/OpenDataMain
  (200).
- `https://se.situr.gov.ro/OpenData/ExportToExcel?type=listaCazari`: a plain GET returns a 3.9 MB XLSX, *"actualizată la
  04.12.2026"*, **32,346 classified accommodation units**. Columns: `Tip unitate, Nume unitate, Tip categorie, Număr
  spații, Număr locuri, Alte detalii adresă, Tip localitate, Localitate componentă, Localitate, Județ, Email, Web, Tip
  Operator Economic, Operator Economic, Număr Înregistrare, Cod Unic Înregistrare, Număr autorizație, Dată emitere
  autorizație`. Locality filled in 32,285 rows, places in 32,303, CUI in 24,924. Further lists: restaurants, ski slopes,
  resorts, agencies, and units struck off ("radiate") or withdrawn ("retrase"). The HTML map has coordinates in its
  markup (quality not checked).
- Locality names (village + commune) → SIRUTA by name matching; no SIRUTA in the file. Updated daily.
- Licence: **no licence or terms text found**. The list has emails and sole traders' names: publish counts only.
  Built under the owner's rule for public-institution data with a blank licence (Research 06).
- TEMPO TUR101C (units) and TUR102C (places) per locality (1,701 localities), 1990–2026: built.

### Other TEMPO per UAT
LOC108B building permits (3,173 localities, 2002–2025), SOM101E/F registered unemployed (monthly to 2026-09), GOS112B
public transport vehicles (222 localities), SCL101C and SCL104D–112B school units and equipment, ART113A museum
visitors: built. ART104A/ART101B older series, GOS111A (to 2004), SAN103B (2013 only): stale.
Electricity use per UAT: none found (only heat GOS109A and gas GOS118A, both built).

### Public money (MDLPA, ANPIS)
- `plati-anghel-saligny-*` (51 packages; sheets `INFRASTRUCTURA`, `GAZE`; UAT names + county; 2023–2024 monthly;
  `CC-BY-4.0`), `plati-pndl-*` (`uk-ogl` / `CC-BY-4.0`, 2019–2021), `statii-reincarcare-vehicule-electrice-finantate-prin-pnrr`
  (2,392 rows `Beneficiar, Județ, Statii`, 2024-07, `CC-BY-4.0`): built.
- ANPIS minimum inclusion income (`raport-privind-ajutorul-social-venitul-minim-garantat`, county, monthly 2024, Latin-1
  damage such as `ARGE?`, `uk-ogl`): not read; the built VMG series (`anpis-vmg`) is the 2018–2023 `vmg` package.

### Companies: ANAF identification and MF financial statements
- `date_de_identificare_platitori_actualizate_iunie_2026` (`CC-BY-4.0`, 2 × ~435 MB, `^`, not UTF-8) gives CUI →
  locality + county, the bridge procurement needs. `situatii_financiare_2008…2025` (2019–2025 `CC-BY-4.0`, older
  `uk-ogl`): per-CUI accounts incl. `i13` net turnover and `i20` average employees. Built (DPIA:
  [../13-business-registers-dpia.md](../13-business-registers-dpia.md)).

### Points and areas
- ANAR `hidrografie` (SHP: basins, sub-basins, dikes, lakes, reservoirs, dams, springs, rivers 160 MB; `CC-BY-4.0`,
  modified 2026-09-16): built (rivers, dams, lakes).
- ANAR `directiva-inundatii-2007-60-ce-ciclul-ii` (APSFR XML per basin, 2019, `CC-BY-4.0`): geometry not verified.
- ANPM `lista-instalatiilor-ippc` (`uk-ogl`, no coordinates seen) and INP Wiki Loves Monuments 2011/2012: not used.

**Not verified:** terms for prezenta.roaep.ro, SITUR and plati.afir.info; ANCPI per-UAT data after 2024-01; the
quality of the SITUR map coordinates.
