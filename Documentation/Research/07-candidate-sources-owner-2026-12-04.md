# 07 — Candidate sources from the owner (2026-12-04)

**Status (2026-12-05): researched in Research 07 and built or ranked since; what happened to each candidate is in
[11-research-07-status.md](11-research-07-status.md).** The owner found these sources on 2026-12-04. When listed, nothing here had been checked
yet, not even whether each site still works or has moved to another domain (owner: not all are guaranteed to work;
Romanian data is fragmented across many publishers). Also unknown: licence, commercial use, attribution, format, coverage and how often each is updated are all unknown. Before any
of them goes into the pipeline, it needs the usual checks (`ai_docs/index.md` → Gotchas). The owner's rule
"take all public data" applies, and no requests are sent to publishers. Some entries are live feeds or third-party
apps rather than sources Locatrix can publish from: see "Fit" in each list.

## Owner's highlights

### Schools: plusedu.ro (https://www.plusedu.ro/)
- The site says it is synthesised from the Ministry of Education's official data on data.gov.ro, bacalaureat.edu.ro,
  admitere.edu.ro and evaluare.edu.ro. Reuse terms quoted from the site: *"Dacă decideți să folosiți sau republicați
  statistici preluate de pe acest site, vă rugăm să menționați sursa cu link."* (credit with a link).
- The owner's observation: its school list is more current than OpenStreetMap. In Cisnădioara the school no longer
  exists (accurate here), while OSM still shows it as open.
- To check: whether the underlying ministry files (school network, Bac, admissions, national evaluation) are ones
  Locatrix already reads (`ro-school-network`, `ro-baccalaureate`, `ro-national-evaluation`). If they are, plusedu.ro
  is a cross-check rather than a new source. Find out which school-network file and year it uses; the primary
  publisher stays preferred over a derived site.

### Hospitals: Ministry of Health (https://ms.ro/ro/unitati-sanitare/)
- The owner's hospital map (given 2026-12-04): the Ministry of Health's list or map of health units, a primary
  publisher. Check what it offers (a download or API, fields such as type, beds, address and coordinates), its terms,
  and how it compares with `ro-health-units-uat` (health yearbook, INSP) and OSM hospitals.

### Other links from the owner
| Link | What it appears to be | Fit (to check) |
|---|---|---|
| https://www.cnadnr.ro/ | CNAIR: national roads and motorways, restrictions, works | Road network and restrictions; live bulletins are out of scope for a static build |
| https://cestrin.maps.arcgis.com/apps/webappviewer/index.html?id=210f9dcdbeaf48349e3ed19e92ee2f19 | CESTRIN (CNAIR's road technical centre) ArcGIS web app | Check for an open feature service behind it, and its terms |
| https://cestrin.maps.arcgis.com/apps/webappviewer/index.html?id=4fe4bd26db9d4cfb8f169744e12e0139 | A second CESTRIN ArcGIS web app | As above |
| https://dispecerat.andnet.ro/harta.php | ANDNET dispatch map (roads, near real time) | Live; possibly road conditions or counts. Terms unknown |
| https://map.arsc.ro/judet/SB | ARSC Smart City map, by county (here Sibiu) | Projects per county; a third-party compilation |
| https://calitateaer.ro/public/home-page/?__locale=ro | RNMCA national air-quality network (official) | Station values; yearly aggregates per station could become an overlay. Compare with the EEA E1a data Locatrix already uses |

## The owner's structured list (50 entries, as given)

Grouped by the list's own `category` (name, URL, cadence, access type, the note as given).

**Real-time or frequent** (live feeds; a static build can only publish periodic aggregates of them):
- 2 RNMCA Calitate Aer, https://www.calitateaer.ro: hourly, web and API. Air-quality network stations.
- 3 AQICN Romania, https://aqicn.org/map/romania/: near real time, web and API. Aggregated stations and sensors.
- 4 IQAir Romania, https://www.iqair.com/air-quality/romania: hourly, web and API. AQI and PM2.5 by city.
- 5 OpenSky Network, https://opensky-network.org: live, REST. ADS-B aircraft positions.
- 6 AISHub, https://www.aishub.net: live, stream. Ship positions (Black Sea, Constanța, Danube).
- 7 InfoFer Mersul Trenurilor, https://mersultrenurilor.infofer.ro: live, portal. Train departures and arrivals.
- 10 TomTom Traffic Flow API, https://developer.tomtom.com: live, REST and tiles. Traffic density and speed.
- 11 HERE Traffic API, https://www.here.com: live, REST and tiles. Flow and incidents.
- 12 NASA FIRMS, https://firms.modaps.eosdis.nasa.gov: hours, API/WMS/CSV. Active fires from satellite.
- 13 EMSC Seismic Portal, https://www.emsc-csem.org: minutes, GeoJSON API. Earthquakes (Vrancea).
- 14 USGS Earthquake feed, https://earthquake.usgs.gov/fdsnws/event/1/: minutes, GeoJSON. (USGS is already a
  Locatrix source.)
- 15 Open-Meteo, https://open-meteo.com: hourly, JSON. Weather and air models by coordinate.
- 43 ANM, https://www.meteoromania.ro: near real time, bulletins. Forecasts and warnings. (ANM is already a source.)
- 44 INHGA, https://www.hidro.ro: near real time, bulletins. River levels, flows and hydrological warnings.
- 45 CNAIR InfoTrafic, https://www.cnadnr.ro: near real time, bulletins. Road state, restrictions and works.

**Open-data catalogues:**
- 16 data.gov.ro, https://data.gov.ro, and 17 its CKAN API, https://data.gov.ro/api/3/action/package_list: already
  used (ADR on CKAN sources).
- 32 data.europa.eu, https://data.europa.eu: an EU catalogue, harmonised.
- 34 HDX Romania, https://data.humdata.org: already used.
- 37 ANCOM, https://www.ancom.ro: telecom and broadband (internet speeds, infrastructure).
- 38 Ministerul Finanțelor, Execuție Bugetară, https://mfinante.gov.ro: monthly budget execution, central and local
  (UAT). It may answer the open "local budgets 2015–2023" gap.
- 39 SICAP / SEAP, https://www.e-licitatie.ro: daily public procurement.
- 40 MySMIS / Fonduri Europene, https://mfe.gov.ro: EU-funded projects and allocations.
- 41 ANRE, https://www.anre.ro: energy market reports.

**Statistics:** 18 INS TEMPO Online, http://statistici.insse.ro:8077/tempo-online/: already used.

**Geospatial / GIS:**
- 19 geo-spatial.org, http://www.geo-spatial.org: GIS layers (boundaries, hydrography, elevation).
- 20 ANCPI Geoportal, https://geoportal.ancpi.ro: already used for boundaries (WMS, orthophoto).
- 21 OpenStreetMap, 22 Geofabrik extracts, 23 Overpass API: OSM is already used (ODbL).
- 29 OpenFlightMaps LR, https://openflightmaps.org/downloads/lr/: aeronautical data (AIRAC cycle).
- 31 Copernicus Land, https://land.copernicus.eu: CORINE land cover and elevation (= open item C6, needs an ADR).
- 33 Eurostat GISCO, https://ec.europa.eu/eurostat/web/gisco: boundaries are non-commercial (R-04, not used); the
  census grid is used.

**Remote sensing:** 30 Copernicus Data Space, https://dataspace.copernicus.eu: Sentinel-1/2/5P imagery.

**Infrastructure:** 42 Transelectrica, https://www.transelectrica.ro: the national power system and grid; 46
Submarine Cable Map, https://www.submarinecablemap.com: cable routes and landings.

**Example apps (references, not sources):**
- 1 CFR network simulator, https://cfr.webgis.ro: animated trains from GTFS on data.gov.ro. The GTFS feed itself is a
  candidate source.
- 8 FreeCam airfields, https://freecam.ro/en/airfields; 9 AllTrafficCams borders,
  https://alltrafficcams.com/live/webcams/romania/border-crossings/: webcams.
- 24 ARSC Smart City map, https://map.arsc.ro; 25 ARSC energy projects, https://proiecte-energie.arsc.ro; 26 ARSC Smart
  City Index, https://index.arsc.ro: third-party compilations; trace each back to its primary data.
- 27 RO-ADAPT, https://roadapt.ro: a climate-adaptation geoportal (relevant to C6).
- 28 Bucureștiul Meu, https://bucurestiulmeu.ro: an example of an urban multi-layer map.
- 35 Fiipregatit.ro (DSU), https://fiipregatit.ro; 36 RoDiaspora (MAE), https://rodiaspora.mae.ro.
- 50 "God's Eye View" repository, https://github.com/bilawalsidhu/gods-eye-view: a reference for layers and modes;
  check its licence before reusing any code.

**Tech stack (not sources):** 47 CesiumJS, 48 MapLibre GL JS (already used), 49 deck.gl. Any adoption needs a licence
check (CLAUDE.md).

## Next step (when the owner says so)

1. **First, check that each site still works** (owner, 2026-12-04: not all are guaranteed to; domains change and
   Romanian data is fragmented across many publishers). For each link: does it answer, is it the same publisher, did
   it move to a new domain (follow redirects; search the publisher's name), and is the data still served. Record the
   date checked, the final URL and the HTTP result; mark a dead link "dead" with the date instead of deleting it.
2. Per working source: licence, commercial use, attribution string, format, coverage (level and years), update cadence, and
   whether it is a primary publisher. The results go to `01-data-sources.md`.
3. First candidates by fit with the static, cited-aggregate model:
   - the ministry school files behind plusedu.ro;
   - RNMCA station aggregates;
   - Ministry of Finance UAT budget execution (the 2015–2023 gap);
   - ANCOM broadband;
   - the GTFS rail feed;
   - CORINE (C6).
4. Live feeds (aircraft, ships, traffic, fires, earthquakes) would need M2's backend or a client-side live layer. That
   is a product decision (owner), not a data task.

## Research, 2026-12-04 (first pass)

### Link check (2026-12-04, `curl -L`, 15 s timeout, one request per link)
- **Answer 200** (redirects followed): plusedu.ro, ms.ro/ro/unitati-sanitare, cnadnr.ro, both CESTRIN ArcGIS apps,
  dispecerat.andnet.ro, map.arsc.ro, calitateaer.ro, cfr.webgis.ro, aqicn.org, opensky-network.org, aishub.net,
  InfoFer, freecam.ro (→ www.freecam.ro), FIRMS, EMSC, the USGS FDSN service, open-meteo.com, the data.gov.ro CKAN API,
  TEMPO, geo-spatial.org, Geofabrik (→ `…/romania/index.html`), overpass-api.de, proiecte-energie.arsc.ro,
  index.arsc.ro, roadapt.ro (→ www), bucurestiulmeu.ro (→ www), openflightmaps.org/downloads/lr, Copernicus Data Space,
  data.europa.eu, fiipregatit.ro, ancom.ro, mfinante.gov.ro (→ `/ro/web/site`), e-licitatie.ro (→ `/pub`), mfe.gov.ro,
  anre.ro (www dropped), transelectrica.ro, meteoromania.ro, hidro.ro, submarinecablemap.com, the GitHub repository.
- **Moved:** developer.tomtom.com → docs.tomtom.com.
- **Other answers:** data.humdata.org 202 (a bot check, normal); iqair.com 429 (refuses automated requests);
  land.copernicus.eu 503 (unavailable at the time).
- **No answer** (timeout or connection error): geoportal.ancpi.ro, rodiaspora.mae.ro. Retry; ANCPI's data is already
  used through its download service.
- A 200 only means the page answers: whether data can be downloaded, and on what terms, is the next check.

### By how Locatrix could use it
Locatrix publishes cited values per place, built ahead of time (static files). Each source therefore falls in one of
five groups:

| Group | What Locatrix does with it | Candidates |
|---|---|---|
| **A. Values per place** (pipeline dataset) | A spec or builder, a value per UAT/county per period | Ministry of Education files behind plusedu.ro (schools, Bac, admission, evaluation); Ministry of Finance budget execution per UAT (may close the 2015–2023 gap); ANCOM broadband and coverage; SEAP procurement and MySMIS EU projects (sums per UAT, through their data.gov.ro exports); ANRE / Transelectrica (energy, mostly national or county) |
| **B. Points and areas** (overlay) | GeoJSON or PMTiles with credits, counted per place | Ministry of Health units (hospitals with type and beds, if downloadable); schools with their open/closed state (a fix for OSM's stale schools, e.g. Cisnădioara); RNMCA stations; CNAIR/CESTRIN roads (if the ArcGIS apps expose a public feature service); ARSC energy projects; the GTFS rail stops (data.gov.ro); OpenFlightMaps airfields; submarine cable landings |
| **C. Live feeds summarised** (scheduled refresh, B6 `--changed`) | A yearly or monthly aggregate per place, never the live value | Earthquakes per county per year (USGS: public domain; EMSC); fire hotspots per UAT per year (NASA FIRMS archive); air quality annual means per station (RNMCA; compare with EEA E1a, already used); rail service frequency per UAT (GTFS); hydrological warnings per year (INHGA, if archived) |
| **D. Live only** | Not possible in a static build: a live layer in the browser (its own ADR: CORS, rate limits, terms, "live, not checked by Locatrix") or M2's backend | Aircraft (OpenSky), ships (AISHub), traffic (TomTom, HERE: paid; terms usually forbid storing), train positions (InfoFer), road conditions (CNAIR, ANDNET), weather now (ANM, Open-Meteo), webcams |
| **E. Not data** | References for ideas or code | ARSC maps and index, RO-ADAPT, Bucureștiul Meu, cfr.webgis.ro, FreeCam, AllTrafficCams, fiipregatit.ro, RoDiaspora, CesiumJS, deck.gl, the God's Eye repository (licence first) |

### By domain (what each would add)
- **Education:** a current school network with closures; Bac, admission and evaluation results per school. Locatrix has
  three of these as datasets already: the gain is the open/closed state and per-school points.
- **Health:** health units from the Ministry, beside INSP's yearbook (already used) and OSM.
- **Environment and hazards:** air quality (RNMCA), earthquakes (USGS, EMSC), fires (FIRMS), hydrology (INHGA), land
  cover (CORINE, C6), climate (RO-ADAPT, C6). Flood zones (IGSU) are already used.
- **Transport:** roads (CNAIR, CESTRIN, ANDNET), rail (the GTFS feed, InfoFer), air (OpenFlightMaps, OpenSky), sea
  (AISHub). Static parts become overlays and lengths or stops per UAT; live parts are group D.
- **Energy and telecom:** ANRE, Transelectrica, ARSC energy projects, ANCOM broadband.
- **Public money:** budget execution (Ministry of Finance), procurement (SEAP), EU funds (MySMIS). This is the largest
  per-UAT gain after education.
- **Base geography:** geo-spatial.org, Geofabrik, Overpass (OSM is already used), Copernicus imagery (not per place).

### Licence notes (from general knowledge; **all unverified**, check each before use)
- Likely open: USGS (public domain); NASA FIRMS (NASA open data, citation); Copernicus (free and open, with an
  attribution); data.gov.ro files (usually OGL-ROU-1.0, already accepted); OSM and Geofabrik (ODbL, already used);
  EMSC (free, attribution expected).
- Limited: Open-Meteo (CC BY 4.0 data, but the free API is non-commercial); AQICN and IQAir (restrictive; prefer
  RNMCA or the EEA); OpenSky (research or non-commercial terms); AISHub (members who share data); TeleGeography's cable
  map (non-commercial, if it is still CC BY-NC-SA).
- Paid: TomTom and HERE (keys and paid plans; storing results is usually forbidden). Out of scope.
- Third-party compilations (plusedu.ro, ARSC): they ask for a credit with a link. Prefer the primary publisher's files
  and cite both when the compilation adds something (e.g. a school's closure).

### data.gov.ro check (2026-12-04, CKAN `package_search`) — what Locatrix already reads
- **Schools:** the ministry's `retea-scolara-2025-2026` (CC BY 4.0, one 3 MB XLSX, modified 2026-02-26) is **already
  read** (`SchoolNetworkBuilder` → `ro-school-network`, 2025-2026: counts per UAT). The map's school **points** come
  from OSM (`osm-schools`), which is why a closed school (Cisnădioara) still shows. plusedu.ro most likely uses the same
  ministry file. Fix options:
  - geocode the ministry units (UAT + address) into a points overlay; or
  - flag OSM schools with no ministry unit in their UAT.

  Check first whether the XLSX has coordinates. The ministry also publishes `cadre_didactice_24-25` (teachers,
  2026-11-18): not read yet.
- **Health:** `spitale-unitati-paturi` (ms, hospitals and beds at 31.XII.2024, XLS), `unitati-cu-paturi` (INSP),
  ANMCS `acreditarea-unitatilor-sanitare-*` and CNAS `lista-furnizori` are **already read**. Not read yet:
  `paturi-in-spitale`, `paturi-clinice-in-spitale`, `paturi-de-spital-pentru-copii` (ms, 2025-09); and the ms.ro page's
  own list or map (check whether it adds addresses or coordinates beyond these).
- **Air quality:** ANPM's `calitate-aer-*` packages (CC BY 4.0, 2026-05-13) are **already read** (stations overlay and
  measurements). RNMCA's site (calitateaer.ro) is the live view of the same network.
- **Procurement:** `achizitii-publice-2022…2026` (Agency for the Digital Agenda, CC BY 4.0, 16–40 files per year,
  updated 2026-11-26) and the Ministry of Health's procurement by public health units: **not read**. A candidate for
  "public money per UAT" (contracting authority → UAT).
- **Budget execution:** on data.gov.ro only per institution (DLAF, SGG, INA…), not per UAT. The 2015–2023 local-budget
  gap stays: try mfinante.gov.ro's own pages next.
- **Not on data.gov.ro:** GTFS (0 results; the rail feed behind cfr.webgis.ro is elsewhere, find it), ANCOM (0
  results; check ancom.ro's own open-data page).

### Suggested order (owner decides; wave 13 waits for the owner)
1. **Schools:** points from the ministry network instead of (or checking) OSM's; plus teachers (`cadre_didactice`).
2. **Ministry of Health units:** check whether ms.ro offers a download (and coordinates).
3. **Public money:** procurement per UAT (`achizitii-publice-*`); budget execution per UAT from mfinante.gov.ro.
4. **Group C aggregates:** earthquakes and fire hotspots per place and year. Both are open, global and easy to check.
5. **Air quality:** RNMCA station means (compare with EEA E1a first).
6. **GTFS rail feed:** stops and service frequency per UAT.
7. **Group D:** first decide whether Locatrix shows live data at all (an ADR; it changes "every value is checked by the
   pipeline").
