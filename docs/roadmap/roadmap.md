# Roadmap

## Milestone 1: Static data platform MVP (this scaffold)
Goal: a working, deployable app on **real** Romanian data, end-to-end pipeline included.

Scope:
- .NET 10 pipeline (`platform/`) with 4 datasets + 2 reference datasets
  (see [docs/research/01-data-sources.md §7](../research/01-data-sources.md)).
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
| R-03 | INS reuse terms for commercial products not formally confirmed | Legal | Written confirmation from INS (datestat@insse.ro) before commercial launch |
| R-04 | GISCO boundaries are non-commercial | Legal | Not used in production (ADR-0004) |
| R-05 | Administrative changes break time series | Wrong comparisons | Geography editions + change events (M2) |
| R-06 | OpenFreeMap has no SLA | Missing basemap | Map works without basemap; self-host PMTiles in M2 |
| R-07 | Client-side artifacts grow beyond budget | Slow UX | Size budget in pipeline (warn > 5 MB), move to API at trigger |
| R-08 | ONRC data contains personal data | GDPR | Publish only aggregates; DPIA before ingestion |
| R-09 | UI library licensing / churn (PrimeNG moved to a key-based commercial licence) | Legal, upgrade cost | Use MIT Angular Material + CDK (ADR-0010); keep library types out of domain/data-access; check licences of every new dependency |
| R-10 | Stereo 70 → WGS84 transformation accuracy | Misaligned boundaries | Use ANCPI-supplied parameters/TransDatRO for parcel-level data; fine for admin scale |

## Prioritized next tasks (after this scaffold)
1. **Derived indicators** (God's Eye phases A–B are done, [05-gods-eye.md](../research/05-gods-eye.md)): ratios
   such as education units per 1,000 residents, with the formula and both sources in the metadata; then the
   Explore map at UAT level using the published `boundaries-lau.geojson`.
2. **E2E suite**: commit the Playwright smoke test (all pages against the production build, real WebGL via
   SwiftShader) and run it from `./build.sh`. No hosted CI pipeline for now (the owner manages git and CI).
3. **Licence confirmation** with INS (R-03) and a review of the OGL-ROU-1.0 text.
4. **Add datasets** via new builders: Census 2021 by UAT, TEMPO dwellings completed, tourist arrivals,
   school population. Each is a builder + catalog entry.
5. **God's Eye phases C and D** (overlays, then street-level points and vector tiles; ADRs first).
6. **Eurostat flags** (provisional/estimated) surfaced in tables and tooltips.
7. **Shareable URL state** for Explore/Analytics (query params ↔ signals).
8. **Accessibility pass** (keyboard map interactions, colour-blind-safe palettes validated, table alternatives).
9. Start **Milestone 2** backend once any trigger in `04-backend-assessment.md` is scheduled.
