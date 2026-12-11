# transport-infra: research note, 2026-12-04

All checks done 2026-12-04 (samples not kept). Cited from the CESTRIN source records (§1, recommendations 1 and 3).
Built since: `cestrin-road-programme`, `cestrin-roadside`, `cnair-main-roads`, the rail stations and `ro-rail-service`.
Not-built items are listed in [../11-research-07-status.md](../11-research-07-status.md).

## 1. CNAIR / CESTRIN

| Source | Findings |
|---|---|
| cnadnr.ro (CNAIR) | 200 (curl needs a User-Agent). Portal with "Retea in trafic", "Harta proiectelor", "Trafic live"; no open-data section. data.gov.ro has 0 CNAIR datasets. No data files. |
| CESTRIN app 210f9dcd… "Transparență" (Program construcție drumuri) | Public item (owner `cestrin`, 1.18 M views, `https://www.arcgis.com/sharing/rest/content/items/210f9dcdbeaf48349e3ed19e92ee2f19`), Web AppBuilder over webmap `01e0aee6…`. Layer ProgramConstructie: 228 polylines (`categorie_drum, indicativ_drum, de_la_km, pana_la_km, antreprenor, sectorul, lotul, lungime_km, stadiu_actual_fizic, stadiu_actual_financiar, data_inceperii, data_finalizarii, an_deschidere, link_santier`), plus 42 sector-end points. **Public FeatureServer, no key**: `https://services9.arcgis.com/HV2pGmqrtzvagcSy/arcgis/rest/services/ProgramConstructie/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson` returned all 228 features, 7.9 MB (capabilities "Query", maxRecordCount 2000, item modified 2026-10-27). The app's own `utility.arcgis.com/usrsvcs/…` URLs return 403: use services9. No SIRUTA (spatial join to UATs). Licence: item `licenseInfo` and `accessInformation` empty, no copyright text. |
| CESTRIN app 4fe4bd26… "Parcări și spații servicii" | Public (41 k views), webmap `b5b0ed01…`. Public FeatureServers on services9 (found via `https://www.arcgis.com/sharing/rest/search?q=owner:cestrin`): **ParcariPublic** 927 points (`dr_euro, indicativ_gis, judetul, localitate_invecinata, suprafata, pozitie_km, categorie` REFUGIU / SPATIU SERVICII), **SpatiiServiciiPublic** 74 (parking, fuel, toilets, EV charging, toll, restaurant), **BenzinariiParcariCNAIRPublic** 76, **BenzinariiPublic** 493 (`peco_gpl, incarcare_electrica, punct_plata_rovinieta/peaj`). All queryable without a key. Items modified 2020, so the data is old. No licence text. |
| Other CESTRIN items | "Media zilnică anuală - 2022" traffic (MZA, layer `mza2022_ansamblu`) and "Coridoare tranzit refugiați" are only behind the utility.arcgis.com proxy: 403, not queryable. |
| CNAIR road-noise INSPIRE set (MMAP, data.gov.ro `drumurile-principale-din-romania-din-afara-aglomerarilor-art-7-din-directiva-2002-49-ce`) | GPKG 3.7 MB, 299 sections (`roadNationalCode`, `EURoadId`, `annualTrafficFlow` e.g. 4,662,510 vehicles/yr, length, centreline). Only major roads over 3 M vehicles/yr. CC BY 4.0 (`license_id`), modified 2026-03-24. See [Research 11 candidate 5](../11-research-07-status.md#candidate-5-cnair-road-traffic-sections-noise-map-gpkg). |

## 2. Other transport and infrastructure sources
- **ANDNET dispatch** (`https://dispecerat.andnet.ro/harta.php`): CNAIR's operational dispatch map behind a login;
  "© 2026 Copyright: C.N.A.I.R. - S.A."; no terms, API or files. No.
- **Rail timetables** (data.gov.ro organisation `sc-informatica-feroviara-sa`, 9 datasets, one per operator): XML
  (`trnIfSchema_v4.xsd`), one file per timetable year (2026-27 published 2026-12-02; CFR Călători 12.5 MB, valid
  2026-12-13 to 2027-12-11). Stations by code and name only, no coordinates or SIRUTA. Licence OGL-ROU-1.0 for most;
  Ferotrafic CC BY 4.0.
- **Rail stop coordinates**: community converter `https://github.com/vasile/data.gov.ro-gtfs-exporter` (used by
  cfr.webgis.ro), MIT licence (GitHub API); `gtfs-out/stops.txt` has 1,695 stops with lat/lon. README: "Please link back
  to this page if you are using this utility or the generated files". No official GTFS from CFR.
- **InfoFer** (`https://mersultrenurilor.infofer.ro`): journey search only, terms not read; the same timetables are open
  on data.gov.ro.
- **OpenSky, AISHub**: live only, see [../12-keyless-live-sources.md](../12-keyless-live-sources.md) §3.
- **OpenFlightMaps, ANCOM, Transelectrica, ANRE, ARSC energy projects, TeleGeography**: not built; terms and reasons in
  [../11-research-07-status.md](../11-research-07-status.md) §1.

## Recommendations
1. **CESTRIN "ProgramConstructie" FeatureServer**: download the services9 query (GeoJSON, `outSR=4326`, paged by
   `resultRecordCount`), publish an overlay "Motorways and expressways, open and under construction", credit
   "CNAIR / CESTRIN" with the item URL, record the missing licence in the build report, then sum km per UAT/county.
2. **Rail stations from the data.gov.ro timetables** with coordinates from the exporter's `stops.txt`; report stations
   without coordinates.
3. **CNAIR noise-map road traffic** (CC BY 4.0 GPKG) and **CESTRIN parking, fuel and EV points** (927 + 493, `judet`
   field, 2020) as a "roadside services" overlay, with the data's year stated.

**Not verified:** terms of the CESTRIN items beyond the empty `licenseInfo`; reuse terms on cnadnr.ro; the reference
year of the noise-map flows; how the exporter assigns coordinates.
