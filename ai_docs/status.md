# Status (updated 2026-12-02)

## Done (Milestone 1 scaffold, verified)
- Docs: research, architecture, ADRs 0001–0013, roadmap.
- Pipeline builds 4 real datasets plus geography and county boundaries.
  Unemployment is `partial` because of source gaps and defects.
- Web pages: Dashboard, Explore (choropleth, county ranking, UAT table, trend, GeoJSON/CSV export),
  Datasets (list, detail, JSON/CSV download), Analytics (compare ≤ 6 places, correlation), Data operations.
- Checks passing (`./build.sh`): .NET 103 tests, web 65 tests, 27 Playwright e2e tests (apps/web/e2e, all
  pages and God's Eye against the production build, values read from the published data), lint and format
  clean, production build within budgets.
- God's Eye tab, phase A (docs/research/05-gods-eye.md): every county-level indicator as a fill layer,
  Light/Detailed (3D buildings) OpenFreeMap basemaps, place dossier with ranks and CSV, state in the URL.
  Verified in a real browser (Playwright, WebGL via SwiftShader), desktop and mobile.
- God's Eye phase B: UAT polygons from the ANCPI feature service (ADR-0011, Bucharest sectors merged), county →
  UAT fill switch at zoom 8 with the other level as outlines, search over counties and UATs, UAT dossier with
  ranks among 3,181 UATs; new dataset `ro-school-network` (education units per UAT). Browser-verified.
- Derived datasets (ADR-0012): `ro-education-per-capita` (education units per 1,000 inhabitants), formula
  shown in the dossier, Explore and dataset detail. Values checked by hand against both inputs.
- Explore at UAT level: County / Municipality switch (levels from the catalog, `?level=lau`), county borders
  over the UAT fill, name filter on the tables, municipality context and rank in the side panel.
- God's Eye phase C: overlays (ADR-0013) for protected areas (MMAP GeoPackage), ANM weather stations (2025
  climate computed from daily data), ANPM air-quality stations (dataflow D 2024) and USGS earthquakes (USGS-
  authored events only); dataset `ro-protected-area-share` (UAT polygon overlay; Natura 2000 = 22.8 % of
  the country); bivariate 3 × 3 mode (`?compare=`). Values hand-checked; browser-verified.
- Air-quality measurements: 2024 PM10/PM2.5/NO2 annual means, PM10 days above 50 µg/m³ and data capture per
  station from dataflow E1a (Directive 2008/50/EC 90 % rule); overlays can be coloured by a measure
  (`style.measures`, `?measures=<overlay>:<property>`). Checked against an independent script.
- INS reuse request sent by the owner on 2026-12-02 (docs/research/06-ins-reuse-request.md); awaiting the reply.
- Root `build.sh` (all checks) and `run.sh` (dev server on 4210); root `.editorconfig`.

## Known issues / limitations
- The UAT boundary file is 1.9 MB gzipped (loaded on demand); vector tiles later.
- INS TEMPO commercial terms are unconfirmed (R-03). The TEMPO API is undocumented (R-01).
- `ArtifactPublisher.RomaniaCountryInfo` hard-codes the country name. Move it to a country registry
  before adding a second country.
- No dark mode. No hosted CI: the owner handles git and CI; `./build.sh` runs every check locally.
- Offline (basemap blocked) MapLibre logs "Unable to perform style diff" once while falling back to boundaries.

## Next tasks (priority order)
1. INS reply (R-03): apply step 4 of docs/research/06 when it arrives; review OGL-ROU-1.0.
2. God's Eye phase D (street-level points, PMTiles; ADR first); ozone (8-hour target) and other pollutants.
3. More datasets and ratios: Census 2021 by UAT, dwellings completed, tourism; candidates in 05-gods-eye.md §4.
4. Eurostat flags (provisional/estimated) in tables and tooltips; shareable URL state for Analytics.
