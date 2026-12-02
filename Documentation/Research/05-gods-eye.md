# God's Eye: one zoomable map for every dataset (brainstorm)

Research date: **2026-12-02**. Status: **phases A–C built**, phase D tile groundwork built (ADR-0016, 2026-12-02); the rest of D is a proposal. "Verified" means checked against the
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
| Natural risk zones (RORISK, INSPIRE NZ) | IGSU, `zone-de-risc-natural` | Polygons | FileGDB zip, 966 MB | CC BY 4.0 | Overlay; "population in risk zones" | Updated 2026-11-27. Content not inspected. Needs a FileGDB reader (§6) |
| Daily gridded weather 1961– | ANM, `date-meteorologice-zilnice-gridate` (opendata.meteoromania.ro) | Grid | NetCDF per year and variable | CC BY 4.0 | Climate raster; averages per UAT | Needs a NetCDF reader (§6) |
| Weather station climatology | ANM, `climatologie-statii` (odp.meteoromania.ro) | Station points (WIGOS id) | Daily CSV in zips per station-year; EDR API for locations | CC BY 4.0 | Station points | **Built** (phase C), see §4.2 |
| Air quality | ANPM, `calitate-aer-metode-de-evaluare` (dataflow D) and `calitate-aer-date-de-evaluare-primare-validate-…` (dataflow E1a), AQD GML | Station points | XML, 14 MB (D) and 117–358 MB (E1a) per year | CC BY 4.0 | Station points; PM10/PM2.5/NO2 annual means | **Built**: stations and 2024 annual means (§4.2) |
| Earthquakes | USGS FDSN event API | Coordinates | GeoJSON, CORS `*` | US public domain for USGS-authored data (**verified**) | Points sized by magnitude | **Built**, see §4.2. INFP's national catalogue is more complete (*terms to confirm*) |
| OSM POIs (shops, pharmacies, transport, amenities) | Geofabrik Romania extract | Coordinates | PBF, 334.6 MB, daily | ODbL (share-alike) | Points; density per UAT | **Verified** size/date. Keep as a separate ODbL artifact (§6) |
| Overture Places | Overture Maps Foundation | Coordinates | GeoParquet | CDLA-Permissive-2.0 | Points (alternative to OSM POIs) | No share-alike (docs). Overture Buildings are ODbL |
| Census grid 2021, 1 km | Eurostat GISCO (`pub/population-grid/2021`) | Grid cells | Zip, 186 MB (EU) | *to confirm*: page says CC BY 4.0 but lists national exceptions | Population grid | File verified, licence not |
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
  spread over the year, so the 90 % capture applies and no mean is shown. BaP and metals not summarised yet.
- **USGS**: "USGS-authored or produced data and information are considered to be in the U.S. Public Domain"
  (usgs.gov copyrights-and-credits); credit "U.S. Geological Survey". 1,067 events M ≥ 2.5 since 1900 in the
  bounding box; **21 have an ISC-GEM origin** (ISC-GEM catalogue: CC BY-SA 3.0, verified on isc.ac.uk), e.g.
  the 1940 M7.7 Vrancea earthquake. They are not published (share-alike) and are listed in the build report.
  The 1,046 published events start in 1973.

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
- FileGDB (risk zones) and NetCDF (weather grids) need readers. GDAL has .NET bindings; check the licence and
  native packaging in an ADR before adding them, or defer those layers.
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
| **D** | Street level: POIs (OSM or Overture), population grid, risk zones; PMTiles (✅ ADR-0016, protected areas tiled); self-hosted basemap | 3–4 sources, ADRs | Large |

## 8. To confirm before building
- INFP catalogue access and terms (it would add the historical events left out above).
- GISCO 2021 grid and GHSL licence text.
- CNAS provider file and INSP beds file: columns, geography.
- Content of the risk-zone FileGDB.
- ~~PMTiles tooling~~ (ADR-0016: written in .NET); GDAL bindings licence.
- Self-hosted basemap extract size and hosting.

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
- https://eeadmz1-downloads-api-appservice.azurewebsites.net/Pollutant (EEA pollutant notations)
- https://earthquake.usgs.gov/fdsnws/event/1/ (verified count query)
- https://docs.overturemaps.org/guides/places · https://docs.overturemaps.org/guides/buildings
- https://cloudless.eox.at/license-non-commercial · https://eox.at/2023/10/sentinel-2-cloudless-2022/
- https://gisco-services.ec.europa.eu/pub/population-grid/2021/ (verified listing)
- https://ec.europa.eu/eurostat/web/gisco/geodata/population-distribution/population-grids
- https://data.jrc.ec.europa.eu/dataset/2ff68a52-5b5b-4a22-8f40-c41da8332cfe
