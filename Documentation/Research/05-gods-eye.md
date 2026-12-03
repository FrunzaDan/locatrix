# God's Eye: one zoomable map for every dataset (brainstorm)

Research date: **2026-12-02**. Status: **phases A–C built**, phase D tile groundwork built (ADR-0016, 2026-12-02); the rest of D is a proposal,
prepared in §4.3–4.4 and §9 (risk zones read, ADR-0017; grid licence confirmed; OSM POIs and basemap researched). "Verified" means checked against the
live service on that date (HTTP calls from the command line). Anything marked *to confirm* must be checked
before it is built, as for every source (see [01-data-sources.md](01-data-sources.md)).

## 1. Idea

A new tab, **God's Eye** (`/gods-eye`), with one full-screen map on OpenStreetMap data. You zoom from the
whole country down to a street, and the map swaps in finer layers as you go. Click any spot to get a
**place dossier**: everything every dataset knows about that county, that municipality (UAT) and that point.

Rules (unchanged from the rest of Locatrix):
- Every value on the map comes from a cited source through the pipeline. Combined values are derived in the
  pipeline with a written formula, and both sources are cited.
- Layers come from the catalog (a layer manifest), not from code, so a second country only needs data.
- Each layer shows its source, licence and date in the layer panel; source problems go to the build report.

## 2. Basemap: OpenStreetMap, but not from tile.openstreetmap.org

- Keep the current basemap: **OpenFreeMap** (OSM data, vector tiles, no key, verified HTTP 200 for the style).
  It already draws roads, place names and buildings (verified: `positron`, our current style, has a building
  layer from zoom 12; `liberty` has buildings from 13 and 3D buildings from 14), so we don't host any of that.
- Don't use `tile.openstreetmap.org` for the app. Its policy (verified) is best effort with no SLA, it may
  block apps "without notice", and it warns commercial services that access may be withdrawn.
- Production: self-host a Romania extract as a single PMTiles file. The Protomaps daily planet build exists
  (verified: `20261202.pmtiles`, 140 GB, v4.15.2); `pmtiles extract` with a bounding box cuts the country out.
  The extract size is not measured yet. This was already planned as the fix for risk R-06.
- Optional satellite toggle: EOX Sentinel-2 cloudless. Only the **2016** mosaic is CC BY 4.0 (commercial use OK);
  2018 and later years are CC BY-NC-SA, and the EOX WMTS is free for non-commercial use only. → 2016 or nothing.

## 3. Zoom ladder (what you see at each level)

| Zoom | Scale | Fill layer (one at a time) | Overlays and points |
|---|---|---|---|
| 5–7 | Country | County choropleth (all current indicators) | County outlines, earthquakes |
| 8–11 | Region | **UAT choropleth** (3,186 municipalities) | Protected areas, air-quality and weather stations |
| 11–14 | Town | UAT choropleth fades; population grid | Schools, health units, pharmacies (clustered) |
| 14+ | Street | none (basemap buildings) | Individual points with details |

## 4. Candidate datasets

Join key: **SIRUTA** joins straight to our UAT ids (`RO_<SIRUTA>`); **county** joins to NUTS3; **coordinates**
need a point-in-polygon step in the pipeline to find the UAT.

| Dataset | Publisher, where | Join key | Format, size | Licence | Layer | Notes |
|---|---|---|---|---|---|---|
| **UAT boundaries** | ANCPI, ArcGIS FeatureServer `AUAdministrativeUnitRomania` (linked from data.gov.ro `unitati-administrativ-teritoriale-api`) | SIRUTA (`nationalCode`) | GeoJSON via REST, 2,000 features per page | CC BY 4.0 (verified) | UAT fill | **Verified.** See §4.1. Unlocks every UAT dataset on the map |
| School network 2025–26 | Ministry of Education, data.gov.ro `retea-scolara-2025-2026` | SIRUTA per unit and per legal entity | XLSX, 3 MB, 18,022 rows | CC BY 4.0 | Count per UAT; points later | **Built** (phase B): 17,433 education units, all matched to a UAT. Columns: type, status, ownership, street, number, postcode. **No coordinates** |
| Hospital accreditation 2025 | ANMCS, `acreditarea-unitatilor-sanitare-2025` | County (name) | CSV/XLSX/JSON, about 800 rows | CC BY 4.0 | County count; points via OSM match | **Verified**: name, county, accreditation category only. CSV text encoding is broken → use XLSX/JSON |
| Hospital beds | INSP, `unitati-cu-paturi` | *to confirm* | CSV/XLSX | CC BY 4.0 | Beds per 1,000 residents | Listed in 01; columns not inspected |
| Contracted health providers (pharmacies, clinics, home care…) | CNAS, `lista-furnizori` | *to confirm* (address text expected) | XLS, as of 31.03.2024 | CC BY 4.0 | Count per UAT | Columns not inspected; 2024 data |
| Protected natural areas | Ministry of Environment, `arii-naturale-protejate-romania` | Polygons | GPKG, 75.5 MB | CC BY 4.0 | Area overlay; "% of UAT protected" | **Built** (phase C), see §4.2 |
| Natural risk zones (RORISK, INSPIRE NZ) | IGSU, `zone-de-risc-natural` | Polygons (no SIRUTA: spatial join) | FileGDB zip, 966 MB (2.1 GB unzipped) | CC BY 4.0 | Flood overlay (tiles); per-UAT hazard classes | **Built 2026-12-03** (floods only), see §4.3: data from 2016–2017, floods are 1.78 M polygons; reader in ADR-0017 |
| Daily gridded weather 1961– | ANM, `date-meteorologice-zilnice-gridate` (opendata.meteoromania.ro) | Grid | NetCDF per year and variable | CC BY 4.0 | Climate raster; averages per UAT | Needs a NetCDF reader (§6) |
| Weather station climatology | ANM, `climatologie-statii` (odp.meteoromania.ro) | Station points (WIGOS id) | Daily CSV in zips per station-year; EDR API for locations | CC BY 4.0 | Station points | **Built** (phase C), see §4.2 |
| Air quality | ANPM, `calitate-aer-metode-de-evaluare` (dataflow D) and `calitate-aer-date-de-evaluare-primare-validate-…` (dataflow E1a), AQD GML | Station points | XML, 14 MB (D) and 117–358 MB (E1a) per year | CC BY 4.0 | Station points; PM10/PM2.5/NO2 annual means | **Built**: stations and 2024 annual means (§4.2) |
| Earthquakes | USGS FDSN event API | Coordinates | GeoJSON, CORS `*` | US public domain for USGS-authored data (**verified**) | Points sized by magnitude | **Built**, see §4.2. INFP's national catalogue is more complete (*terms to confirm*) |
| OSM POIs (shops, pharmacies, transport, amenities) | Geofabrik Romania extract | Coordinates | PBF, 334.6 MB, daily (also a 724.5 MB GeoPackage zip) | ODbL (share-alike) | Points; density per UAT | **Owner decision 2026-12-02: OSM, separate ODbL artifact.** Prep in §9.1 |
| Overture Places | Overture Maps Foundation | Coordinates | GeoParquet | CDLA-Permissive-2.0 | Points (alternative to OSM POIs) | No share-alike (docs). Overture Buildings are ODbL |
| Census grid 2021, 1 km | Eurostat GISCO (`census/2021/Eurostat_Census-GRID_2021_V3.zip`) | Grid cells (`GRD_ID`, EPSG:3035) | Zip, 566 MB (EU; CSV member 49 MB compressed) | **CC BY 4.0, © European Union (verified 2026-12-02)**; the national exceptions are for GEOSTAT 2011/2006 | Population grid | **Built 2026-12-03** per UAT (`ro-population-grid-uat`, ADR-0022) from the per-country INSPIRE CSV `census/2021/INSPIRE/Data/RO_PD_3035_CSV.zip` (13 MB, Romania's own figures, population values equal to V3); map layer `ro-population-grid` (tiles z6–10, density classes) |
| GHS-POP R2023A, 100 m | EC JRC (GHSL) | Grid | GeoTIFF | *to confirm* (catalogue lists no access limitation) | Population grid, finer | Licence not readable from the catalogue |
| Election results by polling station | AEP, data.gov.ro (2020 parliamentary and local) | Polling station → UAT | CSV, 3–5 MB | CC BY 4.0 | Turnout per UAT | Political data: show turnout only, never a party choropleth without a decision |
| Property transactions, Bucharest sectors 2, 4, 6 | Local tax offices, data.gov.ro | Street name | XLSX/CSV | CC BY 4.0 | — | **Skip**: sector 6 file (verified) has street, zone, areas and year built, **no price** |

Built since (01 §2): TEMPO dwellings completed, tourist arrivals and nights, school population per UAT, with
dwellings and overnight stays per 1,000 inhabitants. Still planned: Census 2021 by UAT, other TEMPO series,
ONRC companies per UAT (aggregates only, GDPR), CORINE land cover per UAT.

### 4.1 ANCPI UAT boundaries (verified)
- `https://services-eu1.arcgis.com/tt6hwS9xmcvnRjQC/arcgis/rest/services/AUAdministrativeUnitRomania/FeatureServer/1`,
  owner `ancpi_admin`, modified 2026-11-18, CC BY 4.0, CORS `*`.
- 3,186 polygons: 2,862 communes, 216 towns, 62 municipalities, 40 county-seat municipalities, **6 Bucharest
  sectors**. `nationalCode` is SIRUTA (`1017` = Alba Iulia), the same code TEMPO uses.
- Stored in EPSG:3844 (Stereo 70); the service reprojects: `outSR=4326&f=geojson` works.
- Our geography has Bucharest as one UAT (`RO_179132`), so the pipeline merges the 6 sector polygons.
- Size for the whole country (server-side simplification): about 200 m tolerance = 3.05 MB raw / **0.82 MB gzip**;
  about 56 m = 7.35 MB / 2.07 MB gzip.
- Caveat: server-side simplification treats each polygon alone, so shared borders can get slivers.
  The pipeline downloads full resolution and simplifies as a coverage instead (ADR-0011).
- **Built (phase B).** Full resolution is slow: about 32 KB per polygon, about 3 minutes per 2,000 polygons
  (95 MB raw, cached). 29 polygons are invalid geometries (self-intersections); they crashed
  `CoverageSimplifier` until repaired with `GeometryFixer`. After repair, 12 polygons still do not match their
  neighbours exactly (reported as a warning). Output at 0.001° and 4 decimals: 3,181 UATs, 7.3 MB raw,
  1.9 MB gzip, loaded only from zoom 8 or when a UAT is selected.

### 4.2 Phase C sources (verified 2026-12-02, built)
- **Protected areas**: one GeoPackage table `pssites` (INSPIRE Protected sites), 1,578 sites, EPSG:4258,
  last change 2025-02-06. Schemes: Natura 2000 (213 SCI, 222 SAC, 171 SPA), IUCN national designations (946),
  Ramsar (20), UNESCO (6). Sites overlap. Overlay simplified at 0.0005° → 4.9 MB raw, 1.2 MB gzip.
  Share of area per UAT computed at full resolution (overlaps merged): country 23.6 % in any site,
  **22.8 % in Natura 2000** (in line with the commonly cited ~23 % terrestrial coverage), Tulcea 74 %.
- **ANM weather**: 140 stations with a location (EDR API `…/edrapi/collections/observations/locations`); the
  bulk folder has 160, the other 20 are reported. Daily columns `wsi,an,luna,zi,ff,p,r,ta,tn,tx`, rain −1 =
  trace. For 2025: 119 stations complete; temperature needs ≥ 95 % of days (1 station short), precipitation
  every day (15 short). Satu Mare checked by hand: 11.7 °C, −11.1, 38.2, 461.1 mm.
- **ANPM air quality**: 204 stations in the 2024 report; 19 closed (end date) left out; 185 shown, typed by
  their sampling points (78 background, 48 traffic, 41 industrial, 11 mixed, 7 without a current sampling
  point). Coordinates EPSG:4326, latitude first. Pollutant codes → EEA notations (checked against the EEA
  download service). The file also names contact persons: never read or published.
- **ANPM measurements (E1a 2024)**: 453 series (one per sampling point and pollutant), hourly or daily values
  with a validity flag; all 453 sampling points are in dataflow D. Validity codes (EEA vocabulary
  `aq/observationvalidity`, archived copy): 1 valid, 2/3 valid below the detection limit, −1 not valid or
  missing, −99 calibration/maintenance; the 2024 file uses only 1 and −1. Rules from Directive 2008/50/EC
  Annex XI A (legislation.gov.uk copy of the EU text): annual mean needs 90 % of the hourly (or daily) values,
  a daily mean 18 hours. Only 119 of 192 PM10/PM2.5/NO2 series reach 90 % (gaps are not split into
  maintenance and other losses), so 54 stations have a PM10 mean, 50 PM2.5, 15 NO2; data capture is shown
  for every series. Highest PM10 mean 36.3 µg/m³ (B-16, 70 days above 50); values checked against an
  independent script. Stations with two instruments for a pollutant show the one with the best capture.
  Rated against today's EU annual limits and the 2030 ones (Directive (EU) 2024/2881, from the EEA's 2025 status
  report tables; EUR-Lex returned no text): PM10 17 meet 2030 / 37 today's only / 0 above; PM2.5 0 / 48 / 2;
  NO2 7 / 8 / 0; 7 stations had more than the 35 PM10 days above 50 µg/m³ allowed.
- **Ozone (E1a 2024)**: rules from Annex VII (legislation.gov.uk `/eudr/2008/50/annex/VII`): 8-hour running
  means (6 of 8 hours, counted on the day they end), daily maximum from 18 of 24 means, a year counts with 5 of
  6 summer months (Apr–Sep) holding 27 daily values. Target value 120 µg/m³ on at most 25 days (averaged over
  3 years), 18 from 2030 (EC "EU air quality standards" page). 35 ozone series; 19 stations get a 2024 count
  (17 within 18 days, B-9 21, B-8 45); 16 series miss the summer-month rule (BV-6: 94 % capture, but May and
  June too short). One year only, so shown as an indication. B-8 and BV-6 checked against an independent script.
- **SO2, CO, benzene (E1a 2024)**: Annex XI limits plus the 2030 values (EC page); 90 % capture as for the
  means (Annex I minimum data capture), a day needs 18 hours. SO2: 42 series, 19 stations qualify, annual means
  3.8–19.1 µg/m³ (all within the 2030 limit of 20), highest hour 202 µg/m³: no hour above 350, no day above 125
  or 50. CO (mg/m³, the only pollutant not in µg/m³): 77 series, many wholly invalid; 13 stations qualify, highest
  daily 8-hour mean 3.51 mg/m³ (MM-3, limit 10, checked by an independent script), no day above 4. Benzene: 3
  continuous hourly series with 30–45 % of hours valid; Annex I's 35 % time coverage is for planned sampling
  spread over the year, so the 90 % capture applies and no mean is shown.
- **Benzo(a)pyrene and metals (E1a 2024, built 2026-12-02)**: EEA codes 5029 BaP, 5018 As, 5014 Cd, 5015 Ni, 5012 Pb
  (all "in PM10"; checked against the EEA download service's pollutant list; dd.eionet.europa.eu refused TLS). 102
  daily series: 10 BaP (fixed, ng/m³), 17 As, 25 Cd, 24 Ni (indicative, ng/m³), 26 Pb (indicative, µg/m³). Values 1
  or −1 only; days not sampled are listed as −1 like lost samples, so the planned samples and Annex IV's 90 % data
  capture cannot be computed. Rule used: valid days / days in the calendar year ≥ the minimum time coverage of
  2004/107/EC Annex IV (`/eudr/2004/107/annex/IV`: fixed BaP 33 %, fixed As/Cd/Ni 50 %, indicative 14 %) or, for lead,
  2008/50/EC Annex I (`/eudr/2008/50/annex/I`: indicative 14 %; fixed needs 90 % data capture). Metals follow ANPM's
  "eight weeks evenly distributed" design (7 days in Feb, Mar, May, Jun, Aug, Sep, Nov, Dec = 56 days, 15.3 %);
  series with 47–49 valid days (12.8–13.4 %) get no mean. BaP RO0074A's daily values repeat within a month (likely
  monthly composites, allowed by Annex IV). Values: target values of Annex I (`/eudr/2004/107/annex/I`: As 6, Cd 5,
  Ni 20, BaP 1 ng/m³), lead 0.5 µg/m³ (2008/50 Annex XI); the EC standards page gives the same values from 2030 (limit
  values under 2024/2881). 13 series short of coverage (incl. BaP OT-3, which starts 10 March: 32.2 %). 2024: 9 BaP,
  17 As, 19 Cd, 21 Ni, 23 Pb station means, all within the EU values (highest BaP 0.91 ng/m³ BV-6, Ni 5.71 BZ-1,
  Pb 0.179 µg/m³ SB-3). 8 valid zeros (3 series) averaged as 0 and reported. Every value checked by an independent script.
- **USGS**: "USGS-authored or produced data and information are considered to be in the U.S. Public Domain"
  (usgs.gov copyrights-and-credits); credit "U.S. Geological Survey". 1,067 events M ≥ 2.5 since 1900 in the
  bounding box; **21 have an ISC-GEM origin** (ISC-GEM catalogue: CC BY-SA 3.0, verified on isc.ac.uk), e.g.
  the 1940 M7.7 Vrancea earthquake. They are not published (share-alike) and are listed in the build report.
  The 1,046 published events start in 1973.

### 4.3 IGSU natural risk zones (verified 2026-12-02; floods built 2026-12-03)
- `NZ.gdb.zip` (966,481,770 bytes, SHA-256 `74f2e00d…94d4`) cached under `data/raw/data-gov-ro/`. Read with a throwaway
  managed probe written from the FileGDB specification (ADR-0017, option 3); not cross-checked with GDAL. FileGDB v10,
  ETRS89 (EPSG:4258), 345 catalogue entries; besides system tables only three hold rows. Package text: RORISK schemas extended to INSPIRE.
- `nzHazardAreaS`: 1,790,977 polygons (127,994,079 vertices, all rings closed). Hazard type is a domain code
  (`dNaturalHazardCategoryValue` = INSPIRE categories); class in `nzHazardAreaS_moi` (one row each, `IFCID` → `RID`).
  Likelihood, return period and probability are the same for every row of a type, so they are not a per-place variable.

| Hazard (code) | Polygons | Class (from the intensity table) | Return period | Valid |
|---|---|---|---|---|
| Flood (8) | 1,781,061 | water depth: low 782,245, medium 763,334, high 235,482 | 10 years (p = 0.1) | 2017-02-24 → 2027-02-24 |
| Meteorological (16) | 3,186 | consecutive dry days, classes 1–5 | 100 years | → 2116 |
| Drought (3) | 3,186 | drought index, classes 1–5 | 10 years | → 2027-01-27 |
| Epidemic (5) | 3,186 | influenza cases, classes 1–5 | 100 years | → 2116 |
| Biological (1) | 244 | avian influenza outbreaks, classes 1–5 (head counts in the text) | 100 years | → 2117 |
| Forest fires (9) | 92 | burnt-area classes 1–4 | 10 years | **ended 2026-10-21** |
| Geological/hydrological (10) | 19 | drought index text (label looks wrong) | 10 years | → 2026-12-22 |
| Earthquake (4) | 3 | PGA classes 1–2 only | 10 years | → 2027-09-02 |

- The 3,186-polygon sets match the ANCPI UAT count (6 Bucharest sectors included), so they look like per-UAT values
  (*to confirm* by a spatial match to our UATs); they would be UAT datasets, not overlays. No landslide layer.
- `nzRiskZoneS` (20,526 polygons, the same UAT shapes per hazard): risk level is 0 for floods, drought, epidemic and
  meteorological, a fixed 7 / −999 for code 10 and 6 / −111 for forest fires; only avian influenza (242) has values
  (in euro). Not publishable as a risk map. Its link to hazard areas (`RID`) is empty.
- Data dates 2016–2017, loaded 2018-03-06. Usable first layer: flood areas (tiles, ADR-0016; 128 M vertices need a
  streaming tiler). The earthquake layer is not a seismic hazard map and must not be shown as one.
- **Built 2026-12-03** from the cached zip (same SHA-256): overlay `ro-flood-zones` (1,781,061 areas; PMTiles zoom 0–9,
  156 tiles, 9,854,106 bytes, under the 10 MiB warning; GeoJSON of 3 generalised outlines, 2.2 MB) and dataset
  `ro-flood-zone-share` (4 indicators × 3,224 places: 3,181 UATs, 42 counties, country). Country: 3.60 % of the area
  (low 0.64, medium 1.31, high 1.65 %); UATs 0–90.15 % (Sulina), 1,414 UATs at 0; counties 0.38–35.74 % (Tulcea). Each
  `build --only` took 13.4 min (16.8 min while other builds swapped), max RSS 3.1–3.5 GB.
- How it was checked: a separate FileGDB reader in JS (written from the specification, not ported) read the same zip:
  flood rows low 782,245, medium 763,334, high 235,482 (= the table above and the build report), all 10-year, all valid
  2017-02-24 → 2027-02-24, loaded 2018-03-06, 113,887,484 points (= the build report's sum). Every tile decoded with the
  `pmtiles` and `@mapbox/vector-tile` packages: one layer, polygons only, one feature per depth class per tile, the same
  five properties as the catalog (`returnPeriod` 10, `validUntil` 2027-02-24); zoom 9 holds 452,356 polygons covering about
  9,000 km² (the share dataset: 3.60 % of the UATs' roughly 236,750 km², about 8,500 km²). Shares of four UATs recomputed by scan-converting the
  raw UAT and flood polygons on a 0.00005° grid (overlaps counted once): Crișan 80.05 % (pipeline 80.02), Horia 17.59
  (17.59, a UAT where the pipeline merged pieces), Giuvărăști 7.31 (7.31), Măgirești 1.27 (1.27); every depth class within
  0.03 points.

### 4.4 GISCO census grid 2021 licence (verified 2026-12-02)
- GISCO population-distribution page, 2021 grid: "EU copyright rules apply, while the licence would be under CC-BY 4.0".
  The list of national exceptions (Romania named, "must not be used for commercial purposes … without prior approval")
  belongs to the **GEOSTAT 2011** grid; Romania is not in the 2006 list; the 2021 grid has none.
- The `read.me` inside `Eurostat_Census-GRID_2021_V3.zip` (read by HTTP Range, file not downloaded): "Copyright European
  Union 2026. The source needs to be indicated and when re-use involves modifications … this must be stated clearly".
  Data received 22/01/2025, final. -8888 = confidential, -9999 = not available; coastal RO cells may have population with
  `LAND_SURFACE` 0.
- INS's own metadata for the Romanian grid (SDMX file in the zip): access and use conditions "noConditionsApply";
  "Census results are public". Eurostat's copyright notice allows commercial reuse with acknowledgement.
- **Reuse confirmed, commercial included.** Attribution: "Source: Eurostat, Census 2021 population grid (1 km), © European
  Union, CC BY 4.0", plus "processed by Locatrix" (cells summed to UATs, or projected and classed for the map).

## 5. How to combine as much as possible on one map

1. **One fill, many overlays.** Only one choropleth at a time (two fills hide each other). Overlays are
   outlines or hatching (protected areas, risk zones); points and clusters sit on top; place names stay above
   data (already done in the current map).
2. **Bivariate mode.** Two indicators on one fill with a 3×3 colour grid (for example unemployment × GDP per
   inhabitant), with its legend. Same rules as the correlation panel: show the caveats.
3. **Points become indicators.** The pipeline assigns every point to its UAT (SIRUTA column or point-in-polygon)
   and publishes both the points and per-UAT counts. That gives densities and ratios next to the raw points.
4. **Derived, cited indicators** (formula and both sources in the metadata):
   schools per 1,000 residents, hospital beds per 1,000 residents, % of the UAT inside protected areas,
   residents living in mapped risk zones (grid × risk polygons), POIs per km².
5. **Place dossier.** Click → the county and UAT under the cursor → every dataset's value for both, with rank
   and period; overlays that cover the point; the nearest points of each layer. Export as CSV with citations.
6. **One time slider** for the layers that have periods; layers without that period show "no data", not an
   older value.
7. **Shareable state.** Centre, zoom, fill layer, overlays and period live in the URL (router input binding).
8. **Search** by UAT or county name from SIRUTA, no external geocoder.

## 6. What it changes in the architecture

- Phases A–B fit the current static pipeline (ADR-0001): the UAT layer is 1.9 MB gzipped, loaded lazily.
- Phase D (hundreds of thousands of points, 100 m grids) needs **vector tiles (PMTiles)**. **Decided (ADR-0016,
  2026-12-02):** a .NET MVT encoder and PMTiles v3 writer in the pipeline (spec CC0; no native tool, no new NuGet);
  the web app reads archives with the `pmtiles` protocol (BSD-3). Protected areas are the first tiled overlay.
- FileGDB (risk zones): **decided (ADR-0017)**, a minimal managed reader; GDAL bindings (MaxRev, 44–58 MB native
  runtime per platform, bundled GPL Poppler) were the alternative. NetCDF (weather grids) still needs its own decision.
- **ODbL**: an OSM-derived POI table is a derivative database. Publish it as its own artifact under ODbL,
  and never merge it into other tables. Overture Places avoids share-alike.
- The `lx-choropleth-map` component stays for Explore. God's Eye gets its own map component that reads the
  layer manifest; both share the colour scales and legend code.

## 7. Phased plan

| Phase | What | New data | Effort |
|---|---|---|---|
| **A** ✅ | God's Eye tab: OSM basemap (Light / Detailed with 3D buildings), county fill for every current indicator, layer panel, dossier, URL state | none | Small |
| **B** ✅ | UAT fill from ANCPI (zoom switch county → UAT), Bucharest merge, search by county or UAT, UAT dossier; education units per UAT. per 1,000 inhabitants as a derived dataset (ADR-0012) | ANCPI, school network | Medium |
| **C** ✅ | Overlays (ADR-0013): protected areas, earthquakes, air-quality and weather stations; % of UAT in protected areas; bivariate mode (`?compare=`) | 4 sources | Medium |
| **D** | Street level: POIs (OSM or Overture), population grid, risk zones; PMTiles (✅ ADR-0016, protected areas and UAT boundaries tiled); self-hosted basemap | 3–4 sources, ADRs | Large |

## 8. To confirm before building
- INFP catalogue access and terms (it would add the historical events left out above).
- ~~GISCO 2021 grid~~ (§4.4: CC BY 4.0) and GHSL licence text.
- CNAS provider file and INSP beds file: columns, geography.
- ~~Content of the risk-zone FileGDB~~ (§4.3). IGSU: is there a newer edition, and an open format or WFS?
- ~~PMTiles tooling~~ (ADR-0016: written in .NET); ~~GDAL bindings licence~~ (ADR-0017, option 1).
- ~~Self-hosted basemap extract size~~ (§9.2: 0.65 GB to zoom 14, 1.26 GB to zoom 15, bounding box); hosting.
- OSM completeness for pharmacies and stops against an official list before any "per 1,000" ratio (§9.1).

## 9. Phase D preparation (wave 2, verified 2026-12-02)

### 9.1 OSM POIs (owner decision: OSM via Geofabrik, separate ODbL artifact)
- Input: `romania-latest.osm.pbf` 334,556,644 bytes (redirects to a dated file, data to 2026-12-01). Geofabrik also
  publishes `romania-latest-free.gpkg.zip` (724,544,208 bytes) that the existing GeoPackage/SQLite reader could open,
  but its simplified classes are documented only in a PDF not read here (*to confirm*); reading tags from the PBF is clearer.
- .NET readers: **OsmSharp** (MIT; deps protobuf-net 3.1.25 Apache-2.0, System.Text.Json). Last stable 6.2.0 (2019);
  active prereleases, latest 7.0.0-pre028 (2026-10-20, net6.0). Or our own PBF reader (protobuf blocks + zlib; we already
  write protobuf in `MvtEncoder`). Points only need nodes; POIs mapped as areas (ways) need node coordinates for a centroid.
- Counts in Romania (Geofabrik taginfo, data to 2026-11-30): pharmacy 4,103 (3,930 nodes); bus_stop 12,572;
  public_transport=platform 14,966; railway=station 1,156; tram_stop 1,348; school 4,746 (3,264 ways); kindergarten 1,498;
  hospital 944; clinic 1,285; doctors 814. The official school network has 17,433 units, so OSM is far from complete for schools.
- First layers: **pharmacies** and **public transport stops**. Leave schools to the official dataset: the OSMF horizontal-
  layers guideline says mixing OSM and non-OSM data for one feature type (gap filling) brings share-alike onto both.
- Size: about 30,000 points for those layers (*estimate*); measured: 4,067 + 16,855 points, 1.4 + 5.3 MB GeoJSON raw (0.15 + 0.54 MB gzipped).
- ODbL duties for the published artifact: it is a Derivative Database (4.4: only under ODbL); keep the licence or its URI
  with it (4.2); offer the whole derived database in machine-readable form for free (4.6: the downloadable GeoJSON
  does that); attribution "© OpenStreetMap contributors, ODbL" linking openstreetmap.org/copyright, visible on the map and
  in the file's metadata (OSMF attribution guideline). Per-UAT counts from OSM are derived data too: publish them only
  inside the ODbL artifact, never mixed into INS ratios.

**Built (2026-12-02, ADR-0018).** Input: `romania-latest.osm.pbf` (334,556,644 bytes, header replication timestamp
2026-12-01T20:58:13Z, osmium 1.16.0), read by our own PBF reader (no OsmSharp). Counts in the extract against taginfo
(data to 2026-11-30): `amenity=pharmacy` 4,103 (3,930 nodes, 173 ways, 0 relations) = taginfo 4,103; `highway=bus_stop`
12,574 vs 12,572 and `public_transport=platform` 14,972 vs 14,966 (one day newer data); `railway=tram_stop` 1,348 and
`railway=station` 1,156 equal. Published: **4,067 pharmacies** (36 lie outside every UAT polygon, in Bulgaria, Serbia,
Hungary and Ukraine: the extract boundary is buffered), 169 of them mapped as areas; **16,855 stops** from 28,001
elements read: 10,128 stop positions and train/metro platforms left out (parts of a stop or station), 789 platforms
or station areas left out as duplicates of a stop node, 229 outside the UATs; bus/trolleybus 12,679, tram 1,439, train
1,963, metro 64, bus stations 710. Operators withheld as possible personal names: 106 (pharmacies), 105 (stops).
Spot checks against api.openstreetmap.org (2026-12-02): node 286688343 (Help Net, 24/7, 44.4227211 N 26.034874 E),
way 31602290 (Farmacia Dona, Suceava; published point inside the 4-node building outline), node 583423 (tram stop
Șoseaua Ștefan cel Mare, STB) all match. Dataset `ro-osm-pharmacies` (pharmacies in 752 of 3,181 UATs) and ratio
`ro-osm-pharmacies-per-10k` (population by domicile 1 Jan 2026; national 1.88 per 10,000): Alba Iulia 37 → 4.9908,
Cluj-Napoca 157 → 4.8329, Slobozia (RO_100549) 1 → 4.6147, each recomputed by an independent script (ray casting in
the published UAT polygons). First download: 4 min 28 s (about 1.25 MB/s), close to `RawStore`'s 5-minute timeout.

### 9.2 Self-hosted basemap (approved; host not chosen)
- **Built 2026-12-02 (ADR-0019)**: `Locatrix.Cli basemap` extracts in .NET (no Go CLI); with the country clip from zoom 10
  (25 km margin) the zoom 0–15 archive is **896 MB** (539,759 tiles); "Hosting the basemap" in ADR-0019 lists what a host needs.
- Source: Protomaps daily planet build (`build.protomaps.com/<yyyymmdd>.pmtiles`, 140 GB, v4.15.2, zoom 0–15). Docs
  discourage hotlinking the builds; copy the extract to our own storage.
- Size, measured by reading the planet's directories over HTTP (all 720,943 tiles of the box found; tile ids
  cross-checked with the `pmtiles` JS reader) for the box 20.2,43.6,29.8,48.3: to zoom 13 **365 MB**, zoom 14 **653 MB**,
  zoom 15 **1,264 MB**. The box includes parts of neighbouring countries and the Black Sea; `--region=<GeoJSON>` with
  Romania's outline would cut it (not measured).
- Buildings: a central Bucharest tile has 38 buildings at zoom 14 and 2,331 at zoom 15 (with `height`, `min_height`), so
  the 3D "Detailed" view needs zoom 15. Command (run once): `pmtiles extract https://build.protomaps.com/<date>.pmtiles
  romania.pmtiles --bbox=20.2,43.6,29.8,48.3 --maxzoom=15` (CLI: one Go binary, BSD-3, ADR-0016).
- Licences: tiles are an ODbL Produced Work of OSM ("© OpenStreetMap" visible on the map); Natural Earth public domain;
  landcover from ESA WorldCover CC BY 4.0 if the `landcover` layer is shown; styles BSD-3 code and CC0 design
  (`@protomaps/basemaps` 5.7.2, npm, BSD-3-Clause); fonts (Noto Sans PBF glyphs) SIL OFL; sprites from MIT tangrams/icons.
  A modified style or tiles must not be called "Protomaps".
- App changes: a self-hosted `style.json` per basemap (Light, Detailed) with source `pmtiles://<host>/romania.pmtiles`
  (protocol already registered), `glyphs` and `sprite` pointing to our copy of `basemaps-assets`; generate the layers with
  `@protomaps/basemaps` (`layers('protomaps', namedFlavor('light'), {lang})`) or commit the generated JSON. The current
  code puts data under the first `symbol` layer, which still works; the Detailed style needs a `fill-extrusion` layer on
  `buildings`; attribution string set on the source. Host must answer Range with 206 and not re-compress (ADR-0016).

## Sources
- https://data.gov.ro/api/3/action/package_search (verified, all data.gov.ro packages above)
- https://www.arcgis.com/sharing/rest/content/items/34caa6c03a5442908871e35a977d643d?f=json (verified)
- https://operations.osmfoundation.org/policies/tiles/ (verified) · https://openfreemap.org/tos/
- https://build-metadata.protomaps.dev/builds.json (verified)
- https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md and `LICENSE` (read 2026-12-02: spec public domain/CC0, code BSD-3)
- https://github.com/mapbox/vector-tile-spec/tree/master/2.1 (MVT 2.1 encoding)
- https://download.geofabrik.de/europe/romania.html (verified size and date)
- https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits (read 2026-12-02)
- https://www.isc.ac.uk/iscgem/download.php (ISC-GEM licence, read 2026-12-02)
- https://data.gov.ro/dataset/arii-naturale-protejate-romania · …/climatologie-statii · …/calitate-aer-metode-de-evaluare
- https://eeadmz1-downloads-api-appservice.azurewebsites.net/Pollutant (EEA pollutant notations; BaP and metal codes re-checked 2026-12-02)
- https://www.legislation.gov.uk/eudr/2004/107/annex/I and …/annex/IV (target values; data quality objectives, read 2026-12-02)
- https://www.legislation.gov.uk/eudr/2008/50/annex/I and …/annex/XI (data quality objectives; lead limit value, read 2026-12-02)
- https://environment.ec.europa.eu/topics/air/air-quality/eu-air-quality-standards_en (values until and as of 2030, read 2026-12-02)
- https://earthquake.usgs.gov/fdsnws/event/1/ (verified count query)
- https://docs.overturemaps.org/guides/places · https://docs.overturemaps.org/guides/buildings
- https://cloudless.eox.at/license-non-commercial · https://eox.at/2023/10/sentinel-2-cloudless-2022/
- https://gisco-services.ec.europa.eu/pub/population-grid/2021/ (verified listing)
- https://ec.europa.eu/eurostat/web/gisco/geodata/population-distribution/population-grids
- https://data.jrc.ec.europa.eu/dataset/2ff68a52-5b5b-4a22-8f40-c41da8332cfe
- https://data.gov.ro/api/3/action/package_show?id=zone-de-risc-natural (verified; FileGDB read 2026-12-02)
- https://github.com/rouault/dump_gdbtable/wiki/FGDB-Spec · https://gdal.org/en/stable/drivers/vector/openfilegdb.html · https://gdal.org/en/stable/license.html
- https://github.com/MaxRev-Dev/gdal.netcore (README, `shared/vcpkg.json`, `tests/gdal-formats/supported_drivers.md`) · NuGet registration API (sizes, licences)
- https://github.com/ujr/LinqPad.FileGdb · https://gitlab.freedesktop.org/poppler/poppler (README: GPL)
- https://ec.europa.eu/eurostat/web/gisco/geodata/population-distribution (2021 grid licence; GEOSTAT exceptions)
- https://gisco-services.ec.europa.eu/census/2021/Eurostat_Census-GRID_2021_V3.zip (`read.me` and RO SDMX metadata read by Range)
- https://ec.europa.eu/eurostat/help/copyright-notice
- https://download.geofabrik.de/europe/romania.html · https://taginfo.geofabrik.de/europe:romania/ (API, tag counts)
- https://github.com/OsmSharp/core (LICENSE.md MIT) · NuGet `OsmSharp` versions
- https://opendatacommons.org/licenses/odbl/1-0/ · https://osmfoundation.org/wiki/Licence/Attribution_Guidelines
- https://osmfoundation.org/wiki/Licence/Community_Guidelines/Horizontal_Map_Layers_-_Guideline
- https://docs.protomaps.com/basemaps/downloads · https://docs.protomaps.com/basemaps/layers · https://docs.protomaps.com/pmtiles/cli
- https://github.com/protomaps/basemaps (README licensing, LICENSE_DATA.md) · https://github.com/protomaps/basemaps-assets
