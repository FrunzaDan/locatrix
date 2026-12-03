# Roadmap

## Milestone 1: Static data platform MVP (this scaffold)
Goal: a working, deployable app on **real** Romanian data, end-to-end pipeline included.

Scope:
- .NET 10 pipeline (`src/API/LocatrixApi/`) with 4 datasets + 2 reference datasets
  (see [Documentation/Research/01-data-sources.md §7](../Research/01-data-sources.md)).
- Angular 22 app: shell + navigation, Dashboard, Explore (county choropleth, indicator/period selection,
  entity details, ranking table, UAT table for TEMPO data), Datasets catalog + detail, Analytics (compare +
  correlation), Admin (read-only build report), CSV/GeoJSON export.
- No runtime API, no database, no auth (ADR-0001).

Exit criteria: pipeline runs from a clean checkout; the app builds, lints, and passes tests; every
displayed number traces back to catalog provenance.

## Milestone 2: Platform backend (8–12 weeks)
1. `Locatrix.Api` (ASP.NET Core 10, OpenAPI + Scalar, health checks) + `Locatrix.Infrastructure`
   (EF Core 10, Npgsql, PostGIS via NetTopologySuite). Docker Compose (postgis + api + web).
2. Move raw/normalized/reference/mart layers into PostgreSQL (schemas per module) + object storage for raw files.
3. Ingestion jobs as a hosted service with a job table; Admin UI becomes interactive (trigger, retry, logs).
4. UAT boundaries from ANCPI (reprojected from EPSG:3844), vector tiles (PMTiles), UAT-level choropleths.
5. Geography versioning: SIRUTA editions, `GeoChange` events, harmonized time series.
6. More datasets: Census 2021 by UAT, TEMPO housing/tourism/education/health series, ONRC companies by
   county/CAEN (aggregates only, with GDPR review).
7. Auth (OIDC, e.g. Entra ID / Keycloak), organizations, saved views.
8. Excel export, shareable links, PNG export of map/chart.

## Milestone 3: Private data & advanced analytics
- Dataset upload (CSV/XLSX) with column mapping, geo matching review, tenant isolation.
- Spatial joins of user points to UATs; catchment/radius analysis.
- Derived indicators (per-capita, growth rates, z-scores), composite indices.
- CLMS land-cover indicators (decide on raster tooling, see ADR-0002).
- Second country onboarding (proves country-agnostic design).

## Risks and technical unknowns

| Id | Risk | Impact | Mitigation |
|---|---|---|---|
| R-01 | TEMPO API is undocumented and may change | Pipeline breaks for INS data | Shape validation, failing loudly, cached raw files, contact INS for official access |
| R-02 | data.gov.ro publishers change file layouts (ANOFM headers, encodings) | Silent misparse | Header-keyword detection, range validation, build fails per dataset with issues |
| R-03 | INS reuse terms for commercial products not formally confirmed | Legal | **Closed 2026-12-03 on the owner's decision** (INS data is public data and may be used). Earlier, mitigated 2026-12-02: commercial use allowed on the owner's decision (public statistics, Law 179/2022, precise attribution). A written INS reply (datestat@insse.ro) is filed if it arrives, no longer waited for ([06-ins-reuse-request.md](../Research/06-ins-reuse-request.md)). INS lists TEMPO-Online on data.gov.ro under CC BY 4.0 (found 2026-12-02); census tables allowed on the owner's decision |
| R-04 | GISCO boundaries are non-commercial | Legal | Not used in production (ADR-0004) |
| R-05 | Administrative changes break time series | Wrong comparisons | Geography editions + change events (M2) |
| R-06 | OpenFreeMap has no SLA | Missing basemap | Map works without basemap; mitigated 2026-12-02: self-hosted Protomaps extract (ADR-0019, 0.9 GB to z15, localhost), OpenFreeMap only a fallback; production: next to the app (owner) |
| R-07 | Client-side artifacts grow beyond budget | Slow UX | Size budget in pipeline (warn > 5 MB), move to API at trigger. 2026-12-03: observations over 5 MiB published per year (ADR-0009 amendment); views load only the years they show (time series load all); dossiers find their years from the manifest's `earlier` list. `public/data` is 305 MB after the TEMPO wave (~30 MB gzipped JSON + 22 MB tiles), accepted by the owner (health units 81 MB; zeros are source values) |
| R-08 | ONRC data contains personal data | GDPR | Publish only aggregates; DPIA before ingestion |
| R-09 | UI library licensing / churn (PrimeNG moved to a key-based commercial licence) | Legal, upgrade cost | Use MIT Angular Material + CDK (ADR-0010); keep library types out of domain/data-access; check licences of every new dependency |
| R-10 | Stereo 70 → WGS84 transformation accuracy | Misaligned boundaries | Use ANCPI-supplied parameters/TransDatRO for parcel-level data; fine for admin scale |
| R-11 | Aggregated sources mix licences (USGS ComCat includes ISC-GEM origins under CC BY-SA 3.0) | Legal (share-alike) | Publish only the part under the verified licence (`net = us`); list the rest in the build report |

## Prioritized next tasks (after this scaffold)
1. **Licence confirmation** with INS (R-03): closed on the owner's decision (2026-12-03: INS data is public data
   and may be used); if INS's written reply arrives, file it in
   [06-ins-reuse-request.md](../Research/06-ins-reuse-request.md). (Done: God's Eye phases A–B, the first derived
   dataset (ADR-0012), Explore at UAT level, the e2e suite.) Wave 3 (2026-12-03,
   [agent-plan-2026-12-03.md](agent-plan-2026-12-03.md)): floods, exam results, local budgets, TEMPO water/sewer/health,
   county vehicles and health.
2. **Add datasets** via new builders: other TEMPO series (`TempoLocalityBuilder` takes any "category, county,
   locality" matrix) and more census tables (7.12 dwellings). Done 2026-12-02: dwellings completed, tourism, school
   population, two ratios; Census 2021 age structure by UAT and the 65+/0–14 shares; dwelling stock, births and
   deaths, medical staff and their ratios; census 7.12 dwellings and housing ratios.
3. **God's Eye phase D** (street-level points, population grid, risk zones, vector tiles). Owner decisions
   2026-12-02: POIs from OpenStreetMap (separate ODbL artifact), self-hosted basemap approved, ADR-0017 (risk-zones
   FileGDB reader) accepted. Air quality is complete for E1a: PM10, PM2.5, NO2, ozone, SO2, CO, benzene,
   benzo(a)pyrene and metals. UAT boundaries are vector tiles since 2026-12-02 (ADR-0016 amendment). OSM pharmacies and
   stops (ODbL, ADR-0018) and the self-hosted basemap (ADR-0019) done 2026-12-02; next OSM layers: hospitals, clinics.
4. **Eurostat flags**: done 2026-12-02 for tables, tooltips, dossier and CSVs (ADR-0009 amendment); left: Analytics
   compare panel, trend charts, Dashboard.
5. **Shareable URL state**: Explore, God's Eye and Analytics done (2026-12-02).
6. **Accessibility pass** (keyboard map interactions, colour-blind-safe palettes validated, table alternatives).
7. **Romanian localisation (i18n)** of the web app (owner, 2026-12-02): English stays the default; basemap labels then
   follow the active language (ADR-0019, `labelLanguage`).
8. Start **Milestone 2** backend once any trigger in `04-backend-assessment.md` is scheduled.
