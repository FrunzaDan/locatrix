# God's Eye: verified source facts for the one zoomable map (2026-12-02)

Built (ADRs 0011, 0013, 0016–0019, 0022; how it works now: `ai_docs/gods-eye/gods-eye.md`). This note keeps the verified
source facts the code cites (§4.1–4.4, §9) and what is still open (§4 table, §8). "Verified" means checked against the
live service on that date. Section numbers are cited from code: do not renumber.

## 2. Basemap sources
- `tile.openstreetmap.org` is not for apps: its policy (verified) is best effort, no SLA, may block apps "without
  notice", and warns commercial services that access may be withdrawn. OpenFreeMap (OSM vector tiles, no key, style
  verified HTTP 200; `positron` has buildings from zoom 12) can still be configured as an external style, with no SLA
  (risk R-06); the default is the self-hosted Protomaps extract (§9.2, ADR-0019).
- Satellite option: EOX Sentinel-2 cloudless. Only the **2016** mosaic is CC BY 4.0 (commercial use OK); 2018 and later
  are CC BY-NC-SA and the EOX WMTS is free for non-commercial use only. Not built.

## 4. Candidate datasets not built (the built ones are in the catalog)

| Dataset | Publisher, where | Format | Licence | Notes |
|---|---|---|---|---|
| Overture Places | Overture Maps Foundation | GeoParquet | CDLA-Permissive-2.0 | Alternative to OSM POIs, no share-alike (docs). Overture Buildings are ODbL |
| GHS-POP / BUILT-S / SMOD (GHSL) | EC JRC, https://human-settlement.emergency.copernicus.eu/download.php | GeoTIFF grids | CC BY 4.0: "The GHSL data are provided under the Creative Commons Attribution 4.0 International (CC BY 4.0) license." (`/faq.php`, read 2026-12-04) | Finer population and built-up grids; zonal stats per UAT |
| Property transactions, Bucharest sectors 2, 4, 6 | Local tax offices, data.gov.ro | XLSX/CSV | CC BY 4.0 | **Skip**: the sector 6 file (verified) has street, zone, areas and year built, **no price** |

### 4.1 ANCPI UAT boundaries (verified)
- `https://services-eu1.arcgis.com/tt6hwS9xmcvnRjQC/arcgis/rest/services/AUAdministrativeUnitRomania/FeatureServer/1`,
  owner `ancpi_admin`, modified 2026-11-18, CC BY 4.0, CORS `*`.
- 3,186 polygons: 2,862 communes, 216 towns, 62 municipalities, 40 county-seat municipalities, **6 Bucharest
  sectors**. `nationalCode` is SIRUTA (`1017` = Alba Iulia), the same code TEMPO uses.
- Stored in EPSG:3844 (Stereo 70); the service reprojects: `outSR=4326&f=geojson` works.
- Our geography has Bucharest as one UAT (`RO_179132`), so the pipeline merges the 6 sector polygons.
- Caveat: server-side simplification treats each polygon alone, so shared borders can get slivers.
  The pipeline downloads full resolution and simplifies as a coverage instead (ADR-0011).

### 4.2 Earthquakes (verified 2026-12-02, built)
- **USGS**: "USGS-authored or produced data and information are considered to be in the U.S. Public Domain"
  (usgs.gov copyrights-and-credits); credit "U.S. Geological Survey". 1,067 events M ≥ 2.5 since 1900 in the
  bounding box; **21 have an ISC-GEM origin** (ISC-GEM catalogue: CC BY-SA 3.0, verified on isc.ac.uk), e.g.
  the 1940 M7.7 Vrancea earthquake. They are not published (share-alike) and are listed in the build report.
  The 1,046 published events start in 1973.

### 4.3 IGSU natural risk zones (verified 2026-12-02; floods built)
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
- Data dates 2016–2017, loaded 2018-03-06. The earthquake layer is not a seismic hazard map and must not be shown as one.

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

## 8. Still to confirm
- INFP catalogue access and terms (it would add the historical earthquakes left out in §4.2).
- IGSU: a newer edition of the risk zones, or an open format or WFS.

## 9. Phase D facts (verified 2026-12-02)

### 9.1 OSM points (ADR-0018)
- Input `romania-latest.osm.pbf` (Geofabrik), 334,556,644 bytes, header replication timestamp 2026-12-01T20:58:13Z
  (osmium 1.16.0), read by our own PBF reader (OsmSharp, MIT, was the alternative).
- Taginfo (data to 2026-11-30): school 4,746; the official school network has 17,433 units, so OSM is far from
  complete for schools.
- ODbL duties: the artifact is a Derivative Database (4.4: only under ODbL); keep the licence or its URI with it (4.2);
  offer the whole derived database in machine-readable form (4.6: the downloadable GeoJSON); attribution "©
  OpenStreetMap contributors, ODbL" linking openstreetmap.org/copyright, on the map and in the file. Per-UAT counts
  from OSM are derived data too: published only inside the ODbL artifact, never mixed into INS ratios. Schools stay with
  the official dataset: the OSMF horizontal-layers guideline says gap-filling one feature type from OSM and non-OSM
  data brings share-alike onto both.

### 9.2 Self-hosted basemap (ADR-0019)
- Source: Protomaps daily planet build (`build.protomaps.com/<yyyymmdd>.pmtiles`, 140 GB, v4.15.2, zoom 0–15). Docs
  discourage hotlinking the builds: copy the extract to our own storage.
- Size, measured by reading the planet's directories over HTTP (all 720,943 tiles of the box found; tile ids
  cross-checked with the `pmtiles` JS reader) for the box 20.2,43.6,29.8,48.3: to zoom 13 **365 MB**, zoom 14
  **653 MB**, zoom 15 **1,264 MB**. Built by `Locatrix.Cli basemap` in .NET with the country clip from zoom 10 (25 km
  margin): zoom 0–15 is **896 MB** (539,759 tiles).
- Buildings: a central Bucharest tile has 38 buildings at zoom 14 and 2,331 at zoom 15 (with `height`, `min_height`),
  so the 3D "Detailed" view needs zoom 15.
- Licences: tiles are an ODbL Produced Work of OSM ("© OpenStreetMap" visible on the map); Natural Earth public domain;
  landcover from ESA WorldCover CC BY 4.0 if the `landcover` layer is shown; styles BSD-3 code and CC0 design
  (`@protomaps/basemaps` 5.7.2, BSD-3-Clause); fonts (Noto Sans glyphs) SIL OFL; sprites from MIT tangrams/icons. A
  modified style or tiles must not be called "Protomaps". The host must answer Range with 206 and not re-compress
  (ADR-0016).

## Sources
- https://data.gov.ro/api/3/action/package_search (verified, all data.gov.ro packages above)
- https://www.arcgis.com/sharing/rest/content/items/34caa6c03a5442908871e35a977d643d?f=json (verified)
- https://operations.osmfoundation.org/policies/tiles/ (verified) · https://openfreemap.org/tos/
- https://build-metadata.protomaps.dev/builds.json (verified)
- https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md and `LICENSE` (read 2026-12-02: spec public domain/CC0, code BSD-3)
- https://github.com/mapbox/vector-tile-spec/tree/master/2.1 (MVT 2.1 encoding)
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
- https://download.geofabrik.de/europe/romania.html (verified size and date) · https://taginfo.geofabrik.de/europe:romania/ (API, tag counts)
- https://github.com/OsmSharp/core (LICENSE.md MIT) · NuGet `OsmSharp` versions
- https://opendatacommons.org/licenses/odbl/1-0/ · https://osmfoundation.org/wiki/Licence/Attribution_Guidelines
- https://osmfoundation.org/wiki/Licence/Community_Guidelines/Horizontal_Map_Layers_-_Guideline
- https://docs.protomaps.com/basemaps/downloads · https://docs.protomaps.com/basemaps/layers · https://docs.protomaps.com/pmtiles/cli
- https://github.com/protomaps/basemaps (README licensing, LICENSE_DATA.md) · https://github.com/protomaps/basemaps-assets
