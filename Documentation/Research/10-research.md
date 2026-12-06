# Research 10: ANCOM, ANRE, Urban Atlas, census building age, city GTFS (2026-12-05)

Research only, written in wave 16 (agent R); no code, no pipeline. One section per topic (the six files and their index
were merged into this one on 2026-12-05).

| Section | Topic | Recommendation (outcome) |
|---|---|---|
| [1](#1-ancom-broadband-and-mobile-coverage-per-uat) | ANCOM broadband and mobile coverage per locality | later: only consultation sheets, licence blank |
| [2](#2-anre-electricity-and-gas-connections-suppliers-prices) | ANRE connections, prosumers, suppliers, prices | later, county level only; no per-UAT data found |
| [3](#3-copernicus-urban-atlas-functional-urban-areas) | Copernicus Urban Atlas, functional urban areas | later: cities only; pages unreachable, licence to verify |
| [4](#4-census-2021-buildings-by-period-of-construction) | Census 2021 buildings by construction period | **built in wave 17** at county level (`ro-census-2021-building-age`) |
| [5](#5-bucharest-public-transport-gtfs-and-gtfs-rt) | TPBI GTFS and GTFS-RT (STB, Metrorex) | static **built in wave 17** (`ro-city-transit`, ADR-0054); live later via proxy |
| [6](#6-other-romanian-city-gtfs) | Cluj, Iasi and other city GTFS | **built in wave 17** with the generic `gtfs-static` kind (16 external.gtfs.ro feeds) |

## 1. ANCOM broadband and mobile coverage per UAT

Research only; no code, no pipeline. Read 2026-12-05 (wave 16, agent R).

- **Publisher:** ANCOM (Autoritatea Nationala pentru Administrare si Reglementare in Comunicatii), https://www.ancom.ro.
- **What is there:** ANCOM published locality lists in public consultations on "white zones": Excel sheets "Localitati
  cu acoperire 0,2,30" and "100" (fixed access classes: none, 2-30 Mbps, 30-100 Mbps, 100 Mbps and more), e.g.
  https://www.ancom.ro/uploads/forms_files/Anunt_Consultare_Publica1614084607.pdf (Feb-Mar 2021) and
  .../anunt_de_publicare_consultare_publica17056691521708355175.pdf (2024). Press (Economica, 2021, quoting ANCOM):
  6,967 localities with 100 Mbps or more; 2,056 only 30-100; 2,371 only 2-30; 2,342 no fixed broadband. Later press:
  93% locality-level fibre (1 Gbps) coverage (2024); 1,635 localities without or partly without access.
  Level: locality (name). Years: 2017, 2021, 2024 snapshots, about every three years. Mobile: no per-locality file seen.
- **Format and size:** Excel sheets inside consultation files; not a stable download. Not checked: file sizes.
- **Open data:** data.gov.ro API search "ancom" returns 0 datasets (2026-12-05). `ancom.ro` pages failed certificate
  verification from this tool, so ANCOM's own open-data page was not read (earlier note: `/date-deschise` was 404).
- **Licence:** none stated anywhere seen. No terms read, so none quoted. Commercial use: unknown. Non-commercial use of a
  public-authority publication is likely fine, but record the gap as in O16 (blank licence, gap recorded).
- **Live feed / CORS / key:** not a live feed; no API.
- **Join:** locality names with county; no SIRUTA in the sheets as described. Needs name matching within the county
  (as the census tables do), unplaced rows reported with counts.
- **Personal data:** none (localities only).
- **Recommendation: later.** Value is high ("no broadband" map) but the file is only reachable through consultation PDFs
  and the licence is blank. Owner question: may we write to ANCOM to ask for the file and its terms (briefs say never ask
  publishers, so only if the owner agrees), or accept a consultation sheet as the source with the gap recorded?
- **Not verified:** the 2024 sheet's columns; whether mobile (4G/5G) coverage lists exist per locality.

## 2. ANRE electricity and gas connections, suppliers, prices

Research only. Read 2026-12-05 (wave 16, agent R).

- **Publisher:** ANRE (Autoritatea Nationala de Reglementare in domeniul Energiei), https://anre.ro.
- **What is there (seen only through others):** monthly prosumer statistics by county (press quoting ANRE: 385,791
  prosumers and 4,281.86 MW on 2026-08-31; Ilfov 21,647, Timis 18,262, Bihor 17,637; end 2024: Ilfov 13,405, 183 MW).
  Network operators file yearly "Anexa situatie prosumatori" appendices: Retele Electrice archive 2021-2025
  (https://www.reteleelectrice.ro/en/?p=18662; format, level not stated on the page). One ANRE PDF for 2023-06-30 is
  already noted in discovery.md. Press also warns that licence lists count by registered office, not by site.
- **Not found:** connections (number of consumption points) per UAT, suppliers per county, prices per UAT. Electricity
  consumption per UAT: none found (discovery.md). Gas: nothing found per county or UAT.
- **Open data:** data.gov.ro "ANRE" search returns only Arhivele Nationale (ANR) records, so no ANRE dataset there.
  ANRE's site was reachable by curl (HTTP 200) but the fetch tool failed on its certificate, so its pages were not read.
- **Licence:** not read, none quoted; commercial terms unknown. Prices (tariffs) are regulated public decisions, but a
  licence for the tables was not seen.
- **Live feed / CORS / key:** none.
- **Join:** county name or code (prosumers); distribution zone for some tables (not a Locatrix level). Per UAT: no.
- **Personal data:** prosumers are people, but only counts and MW per county are published; never per address.
- **Recommendation: later (county level only).** Prosumers per county, per 1,000 inhabitants, is a clean indicator if a
  monthly or yearly ANRE file with a stated licence is found. Owner question: allow a manual read of the ANRE
  "monitoring" page in a browser to find the file and its terms.
- **Not verified:** the official file name and URL after 2023; any gas data.

## 3. Copernicus Urban Atlas, functional urban areas

Research only. Read via search results 2026-12-05; the Copernicus and EEA pages returned HTTP 503, so details below
come from search snippets of those pages and are **partly unverified**.

- **Publisher:** Copernicus Land Monitoring Service (EEA/EU). Product page https://land.copernicus.eu/en/products/urban-atlas;
  2021 edition https://land.copernicus.eu/en/products/urban-atlas/urban-atlas-2021; EEA record
  https://sdi.eea.europa.eu/catalogue/srv/api/records/c82fc17a-a100-4cc8-b1a8-9d3566f57581.
- **What is there:** land cover / land use polygons for Functional Urban Areas (FUA) with over 50,000 inhabitants in
  EEA38 + UK (788 FUAs in the 2018 edition); editions 2006, 2012, 2018, 2021 (2021 is three-yearly). Vector, per-FUA
  pre-packaged FlatGeobuf files plus one archive of all FUAs (2021). EEA also hosts per-city Romanian zips for the
  older edition (Cluj-Napoca ro002l, Braila ro005l). Which Romanian FUAs exist: not confirmed (expected: the larger cities).
  Size: not measured. Minimum mapping unit and classes: not read here.
- **Licence:** snippets say Copernicus data are offered "full, open and free" under Delegated Regulation (EU)
  1159/2013, with registration and licensing conditions; an older record says download "requires authentication".
  Exact licence text and commercial-use wording not read. Copernicus normally allows commercial use with
  attribution; verify before building.
- **Live / CORS / key:** not live. Download may need a free account (we may not create one; owner question).
- **Join:** polygons, not UAT keys. Overlay with UAT polygons (ANCPI boundaries) to compute, per UAT, share of area by
  class and urban fabric. A FUA is not a UAT: commuting zones cut across UATs, so show as an overlay and as
  "share of the UAT inside an FUA", not as a place.
- **Overlap in the repo:** CORINE (01-data-sources.md already notes Urban Atlas as a product) covers all UATs at 25 ha
  units; Urban Atlas is finer (about 0.25 ha urban) but only for cities.
- **Personal data:** none.
- **Recommendation: later.** Useful for urban sprawl and green space per city UAT. Owner question: may a
  free Copernicus account be created to download, and are city-only indicators acceptable (blank for rural UATs)?

## 4. Census 2021 buildings by period of construction

Research only. Read 2026-12-05 (wave 16, agent R); file contents checked by downloading one table.

- **Publisher:** INS, census portal https://www.recensamantromania.ro, release "Rezultate definitive: Fondul de cladiri de locuit"
  (Dec 2023; files revised Feb 2026): https://www.recensamantromania.ro/rezultate-rpl-2021/rezultate-definitive-fondul-de-cladiri-de-locuit/.
- **What is there:** 14 xlsx tables `https://www.recensamantromania.ro/wp-content/uploads/2026/02/RPL2021_Tabel-7.N.xlsx`.
  Period of construction exists only in **7.8** ("Cladiri rezidentiale dupa perioada construirii si tipul cladirii
  rezidentiale": residence environment and **counties**) and **7.9** (by wall material; residence environment only).
  **Table 7.12** goes to counties, municipalities, towns and communes but has **no** construction period (buildings,
  dwellings, rooms, floor area). So building age per UAT is **not published** in these tables.
- **Checked:** 7.8 HEAD 200, 169,805 bytes, Last-Modified 2026-02-20; shared strings list ten
  periods: before 1919, 1919-1945, 1946-1960, 1961-1970, 1971-1980, 1981-1990, 1991-2000, 2001-2010, 2011-2015,
  2016-2021, plus "Informatie nedisponibila"; types: individual house, duplex, row house and others. 7.12 is 253,259 bytes.
- **Licence:** the portal states none; INS reuse terms apply (01-data-sources.md section 2.1: precise source, no
  distortion, commercial use allowed per Law 179/2022; https://insse.ro/cms/en/content/re-use-ess-statistics).
- **Live / CORS / key:** static files, no key; no CORS needed (build-time).
- **Join:** county code or name for 7.8. UAT: not possible from these tables. Eurostat/INSPIRE census grid (INSPIRE
  Geoportal record CENSUS_INS21ES_A_RO_2021_0000) is a 1 km grid; whether it has building age was not checked.
- **Personal data:** none (aggregates).
- **Recommendation: build at county level only** (share of homes built before 1990 / after 2010 per county) as a cheap
  addition to the existing census builders; **no** for UAT. Owner question: ask INS for a UAT cut (INS reuse request,
  Research 06) or accept county level.
- **Not verified:** the county rows of 7.8 (only headers read); SIRUTA in 7.12.

## 5. Bucharest public transport GTFS and GTFS-RT

Research only. Read 2026-12-05 (wave 16, agent R); URLs probed with curl, one request at a time.

- **Publisher:** TPBI (Asociatia de Dezvoltare Intercomunitara pentru Transport Public Bucuresti-Ilfov), https://tpbi.ro;
  maps https://maps.mo-bi.ro. It covers STB (bus, tram, trolleybus), Metrorex and regional operators, one feed.
- **Static:** https://gtfs.tpbi.ro/regional/BUCHAREST-REGION.zip, HTTP 200, 8,642,965 bytes, Last-Modified 2026-11-04;
  Mobility Database mdb-2098: 202 routes (tram, metro, bus, trolleybus), service 2026-10-07 to 2027-01-05, downloaded 2026-11-05.
- **Live:** GTFS-RT at https://gtfs.tpbi.ro/api/gtfs-rt/{vehiclePositions,tripUpdates,serviceAlerts}: HTTP 200 without a key
  (vehiclePositions 1,570 bytes, tripUpdates 32,000 bytes at 2026-12-05 00:00, protobuf, Cloudflare in front, Express).
  **CORS: no `Access-Control-Allow-Origin` header returned** (GET with an Origin header), so not browser-direct; it needs
  the proxy of ADR-0053. Update rate not measured. A tripUpdates size of exactly 32,000 bytes may mean truncation: check.
- **Licence:** none stated. tpbi.ro open-data page and Terms of use were read: no licence; only the disclaimer "Users will use
  the information provided on the site at their own risk." MobilityData and Transitland pages state no licence either.
  Commercial use: not stated. Use needs the "blank licence, gap recorded" rule (O16) and non-commercial (O12).
- **Other feeds:** STB's own `info.stbsa.ro/rp/api` is unconfirmed (live-transport.md). Bucharest city hall open-data portal: not found.
- **Join:** stops have lat/lon: place by point-in-polygon to UAT (Bucharest has 6 sectors; UAT is the municipality unless the
  sector polygons are in the catalog). Counts: stops, routes and departures per day per UAT, including Ilfov communes.
- **Personal data:** vehicle positions only, no drivers or passengers.
- **Recommendation: build static (stops and departures per UAT) now-ish; live later** via proxy. Owner question: write to
  TPBI to ask for the licence and rate limits (otherwise the gap is recorded).
- **Not verified:** whether the feed refresh is hourly or faster; STB-only vs all-operator split.

## 6. Other Romanian city GTFS

Research only. Read 2026-12-05 (wave 16, agent R).

- **Hub:** https://external.gtfs.ro (GTFS Inspector; list `https://external.gtfs.ro/metadata/feeds.json`). It hosts, "self"
  mirrored, feeds for Cluj, Iasi, Craiova, Constanta, Oradea, Sinaia, Zalau, Satu Mare, Braila, Dej, Tulcea and others
  (also Bulgaria, Moldova). No licence or terms text on the site.
- **Cluj (CTP):** https://external.gtfs.ro/cluj/CLUJ.zip, 1,763,164 bytes, Last-Modified 2026-11-15; Mobility Database
  mdb-2121: "Official Feed", no validation errors, service 2026-11-01 to 2027-04-30 (the earlier note "likely expired" is out
  of date). Licence: none stated.
- **Iasi (CTP Iasi):** https://external.gtfs.ro/iasi/IASI.zip, 914,845 bytes, Last-Modified 2026-09-19; 53 routes (tram, bus);
  no licence; the older GitHub exporter notes missing stop times (check stop_times).
- **Timisoara (STPT), Brasov (RATBV):** no feed at external.gtfs.ro (404 for the guessed paths). Transitland lists an active
  RATBV static feed (page 403 from this tool, unread). STPT: only its site and app; no open GTFS found.
- **Others seen:** Sibiu Tursib (57 routes), Ploiesti Express (gtfs.opendev.ro/GTFS-305.zip, community), the rail feed
  (already in live-transport.md, OGL-ROU-1.0 per MDB, mdb-1104 states none).
- **CORS / key:** static files, no key; CORS not checked for the zips (CLUJ.zip and feeds.json returned no ACAO header). Build-time only.
- **Join:** stops lat/lon to UAT by point-in-polygon, as the rail GTFS plan; same keys as section 5.
- **Personal data:** none.
- **Recommendation: later**, together with Bucharest: one generic GTFS builder (stops and trips per day per UAT) fed by a
  list of feed URLs in the spec, so no city is hard-coded. Coverage is uneven (a dozen cities), so show "no feed" as
  no data, never zero. Owner question: accept feeds with a blank licence (O16 rule), or ask each operator?
- **Not verified:** each feed's calendar, licence on the operator's own site, Brasov and Timisoara data.
