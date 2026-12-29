# Research 17: Romania's INSPIRE geoportal (2026-12-29)

Does https://geoportal.gov.ro/metadata_manager_v2/ help us? The endpoints of its records were opened publisher by publisher;
the counts and licences marked ✔ were checked twice. Everything below was seen on 2026-12-29 unless marked *not verified*.

## 1. Answer

It is finished, but it is **only a catalogue**: 240 records of about 30 institutions (120 datasets, 119 services, 1 series) and no data of its own. Many of the
servers behind it are down, restricted or years old. The one new dataset worth building straight from its links was the mining
perimeters (§2). The better finds are files the same publishers put on **data.gov.ro** under open licences.

- Search API without a key (Esri Geoportal Server): `…/metadata_manager_v2/elastic/metadata/_search?size=300`, `…/opensearch?f=json`, CSW at `…/csw`; one
  record as ISO XML: `…/rest/metadata/item/<id>/xml`.
- **Every record says "modified 2026-12-24"**: that is the day of the harvest, never the age of the data.
- `INSPIRE_Directive_Article13_1x` is a limit on public access and can stand beside an open licence: read both, record both.
- The same ANAR layers are CC BY 4.0 on data.gov.ro and "Utilizare pe bază de solicitare scrisă" in the geoportal. We use the data.gov.ro files.

## 2. Built from this research (ADR-0140, ADR-0141, ADR-0142)

| Ids | Source (data.gov.ro, ANAR, CC BY 4.0 ✔) | What |
|---|---|---|
| `ro-river-status`, `ro-lake-status`, `ro-river-status-km`, `ro-river-status-share` | [`directiva-cadru-apa-2000-60-ce`](https://data.gov.ro/dataset/directiva-cadru-apa-2000-60-ce) `dca_art_5.zip`; shapes in [`zone-de-administrare-…`](https://data.gov.ro/dataset/zone-de-administrare-restrictie-reglementare-si-unitati-de-raportare) | 3,026 surface water bodies ✔: 2,741 rivers and 285 lakes and coastal waters, every current shape has a status and every status a shape |
| `ro-groundwater-status` | the same package, `art-3_6.zip`; shapes in [`geologie`](https://data.gov.ro/dataset/geologie) | 143 bodies ✔: chemical status good 131, poor 12; quantity good in all |
| `ro-water-intakes`, `ro-water-intakes-count` | [`zone-protejate`](https://data.gov.ro/dataset/zone-protejate) `captari.zip` | 3,577 intakes with 5,043 wells or inlets ✔ (the map service counts the wells, which explains its larger number); 3,340 in force. Names are left out: some are of private persons |
| `ro-dykes`, `ro-dykes-km` | [`hidrografie`](https://data.gov.ro/dataset/hidrografie) `diguri.zip` | 3,063 lines ✔, 9,463 km by the source |
| `ro-noise-day`, `ro-noise-night`, `ro-noise-area`, `ro-noise-area-share` | Ministry of Environment, CC BY 4.0 ✔: [roads](https://data.gov.ro/dataset/harti-de-zgomot-drumuri-principale-din-afara-aglomerarilor-art-10-directiva-2002-49-ce) (GPKG, 340 MB), [railways](https://data.gov.ro/dataset/harti-strategice-de-zgomot-pentru-caile-ferate-principale-din-romania) (46 MB), [airport](https://data.gov.ro/dataset/harti-strategice-de-zgomot-aeroport-henri-coanda-art-10-din-directiva-2002-49-ce) (0.2 MB) | 299 road sections, 5 railway sections, Otopeni; Lden and Lnight in 5 dB bands, traffic of 2021 ✔. No city noise maps found |
| `ro-mining-perimeters`, `ro-mining-area` | [ArcGIS layer](https://services-eu1.arcgis.com/uX65j1ITx4VTS3tf/arcgis/rest/services/mr_exploatare/FeatureServer/0) of the mining regulator (not data.gov.ro), item licence CC BY 4.0 ✔; the geoportal record says "Condiții necunoscute" with `Article13_1d` | 329 perimeters ✔, list of 2025-07-21. No gold, silver, rare metals or radioactive ores |
| `ro-seveso-sites` | [ANPM](https://data.gov.ro/dataset/amplasamente-seveso), CC BY 4.0 ✔ | 185 sites of 2024 ✔; county from the site's code (37 counties), no town |
| `ro-polluter-sites`, `ro-polluter-air`, `ro-polluter-water`, `ro-polluter-waste` | ANPM, E-PRTR, OGL-ROU-1.0 ✔: [sites](https://data.gov.ro/dataset/registrul-poluantilor-emisi-si-transferati-complexe-industriale), [air](https://data.gov.ro/dataset/registrul-poluantilor-emisi-si-transferati-emisii-in-aer), [water](https://data.gov.ro/dataset/registrul-poluantilor-emisi-si-transferati-emisii-in-apa), [waste](https://data.gov.ro/dataset/registrul-poluantilor-emisi-si-transferati-deseuri-transferate) | 2016–2023, waste to 2022 ✔: 745 sites in 2023, 4,944 rows into air, 1,359 into water, 5,889 of waste; the rows name the town. Not read: 104 rows of water sent to other sites' plants |
| `ro-landfills`, `ro-landfills-count` | [ANPM](https://data.gov.ro/dataset/depozitare-deseuri), OGL-ROU-1.0 ✔ | 48 landfills with coordinates, January 2023 ✔ |

Status codes ✔: WFD Reporting Guidance 2016 (CIS Guidance Document No. 35,
[PDF at MITECO](https://www.miteco.gob.es/content/dam/miteco/es/agua/publicaciones/Guidance%20No%2035%20-%20WFD%20Reporting%20Guidance.pdf)): ecological 1 high, 2 good, 3 moderate, 4 poor,
5 bad (page 49); chemical 2 good, 3 poor, U unknown (pages 62, 86); confidence 1 low, 2 medium, 3 high (page 50). The EEA's code lists were down.

## 3. Not used

The coal and peat perimeters (20, all of them also in the 329 ✔), petroleum (30 blocks of one tender round of 2010) and exploration (2).

## 4. Flood zones, before IGSU's edition expires (2027-02-24)

- **No openly licensed newer vector file was found.** ANAR's service `NZ_View` has 2,439 hazard polygons (layer 5 ✔) loaded in May 2026: river, flash, rain and sea
  floods, for 10, 1 and 0.1 %. The whole is `https://inspire.rowater.ro/download_data/NZ/NZ.zip`, 4,857,603,846 bytes ✔, a FileGDB not opened.
- **Not the same map (compared 2026-12-29).** The owner agreed to the switch if the two are "kind of the same". Both sets for a flood of once in 10 years, on a grid of about 100 m, per
  UAT (731 of ANAR's 733 zones; the service failed on two small ones):

  | | IGSU 2017 (ours) | ANAR, loaded 2026 |
  |---|---|---|
  | Share of the country | 3.6 % | 2.9 % (rivers alone 2.4 %) |
  | UATs with more than 0.5 % | 1,461 | 1,896 (1,348 in both) |

  81 % of the UATs with a zone in either differ by at most 3 points, the median by 1.1; rank correlation 0.70. But ANAR's set has **almost nothing in the Danube Delta** (Sulina
  90 → 3 %, C.A. Rosetti 70 → 0 %, Crișan 80 → 0 %) and much more around Galați (4 → 47 %) and the lagoons north of Constanța (Istria 0 → 48 %). ANAR's has no water depth, which our
  layer is coloured by. Not measured: why they differ.
- **It is the second round of maps** (reported 2022-10-12; national summary of the flood risk plans, mmediu.ro, "Sinteza PMRI Ciclul II"): the plan counts 526 areas at risk, 94 of them for flash floods
  and 17 for rain floods; the service has 535 river, flash, rain and sea areas for 1 %, of them 94 flash and 18 rain ✔. The geoportal's record still describes the first round (2014).
- **Two sets for 1 %.** 537 of the 1,072 areas carry the category "meteorological / climatological" ✔. ANAR's brochure (crisuri.rowater.ro, 2022, page 6): besides the yearly probabilities "pentru toate
  APSFR-urile se va considera şi 1%CC care reprezintă scenariul privind schimbările climatice". They are that scenario; Clar leaves them out.
- **Only chosen stretches.** The record: "neacoperirea unei zone din țara noastră nu conduce la concluzia că zona respectivă nu poate fi expusă riscului la inundații"; not precise enough for designing buildings.
- **Terms**, quoted in `anar-flood-zones.source.json`: non-commercial use with a fixed sentence that must be shown. The same text ends with "Materialele livrate se vor folosi numai pentru
  lucrările pentru care au fost solicitate", about data handed over on request. ANCPI's data was dropped for that sentence, among other things (§5); here the same record also allows non-commercial reproduction outright.
  **Decided by the owner (2026-12-29):** ANAR's and ANCPI's data may be used with the source named and the data unaltered.
- **Built** as a second layer, `ro-flood-likelihood` (ADR-0143). IGSU's stays, marked as expired after 2027-02-24. The server can never give the shape of 7 areas, all rain floods: 1959, 2092 (10 %), 2678, 2770 (1 %), 3765, 3866, 3875 (0.1 %) ✔.

## 5. Looked at and dropped

| Publisher | Why |
|---|---|
| ANCPI: parcels, buildings, addresses, TOPRO5 | "Materialele livrate se vor folosi numai pentru lucrările pentru care au fost solicitate"; parcels to 2016, buildings to 2018; the downloads are samples of a demonstration zone; built-up limit and land cover have no service. Water and sewer pipes in 11 counties only. The terms are no obstacle since the owner's decision of 2026-12-29 (§4); the age and the samples are |
| INP, map of historic monuments | The server does not answer: still no official list with coordinates |
| INS, INSP, CFR | 503, 500 and 503 that day. Only CFR's official railway lines would be new; its terms allow viewing only |
| CESTRIN | Download asks for a login (401). Roads of 2016–2017, noise of 2019: ours are newer |
| Transgaz, Transelectrica | Restricted ("secret de serviciu") or no link: not looked for elsewhere |
| APIA, Defence Geospatial Agency | Certificates expired 2026-12-23 and 2026-12-27, not bypassed; APIA's facilities are "numai pentru consultare" |
| Geological Institute, ICPA, ROSA, INCDS | All rights reserved, servers refusing connections, or no data behind the record (virgin forests, soils) |
| Ministry of Environment, nature | Protected areas are ours already (1,578 in both). Habitats and species: coarse, 2013–2016. Sensitive species: restricted, never use |
| ANPM's own servers | Down or without a link; the files are on data.gov.ro (§2) |
