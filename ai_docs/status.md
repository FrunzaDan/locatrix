# Status (updated 2026-12-02)

## Done (Milestone 1 scaffold, verified)
- Docs: research, architecture, ADRs 0001–0010, roadmap.
- Pipeline builds 4 real datasets plus geography and county boundaries.
  Unemployment is `partial` because of source gaps and defects.
- Web pages: Dashboard, Explore (choropleth, county ranking, UAT table, trend, GeoJSON/CSV export),
  Datasets (list, detail, JSON/CSV download), Analytics (compare ≤ 6 places, correlation), Data operations.
- Checks passing (`./build.sh`): .NET 64 tests, web 47 tests, lint and format clean, production build within
  budgets; a Playwright smoke run of all pages against the production build.
- God's Eye tab, phase A (docs/research/05-gods-eye.md): every county-level indicator as a fill layer,
  Light/Detailed (3D buildings) OpenFreeMap basemaps, place dossier with ranks and CSV, state in the URL.
  Verified in a real browser (Playwright, WebGL via SwiftShader), desktop and mobile.
- God's Eye phase B: UAT polygons from the ANCPI feature service (ADR-0011, Bucharest sectors merged), county →
  UAT fill switch at zoom 8 with the other level as outlines, search over counties and UATs, UAT dossier with
  ranks among 3,181 UATs; new dataset `ro-school-network` (education units per UAT). Browser-verified.
- Root `build.sh` (all checks, verified passing) and `run.sh` (dev server on 4210, verified),
  following the sibling repos' script conventions; root `.editorconfig`; Prettier and dotnet format clean.

## Known issues / limitations
- Explore still maps counties only (God's Eye maps UATs). The UAT file is 1.9 MB gzipped; vector tiles later.
- INS TEMPO commercial terms are unconfirmed (R-03). The TEMPO API is undocumented (R-01).
- `ArtifactPublisher.RomaniaCountryInfo` hard-codes the country name. Move it to a country registry
  before adding a second country.
- No e2e suite in the repo (the smoke test was ad hoc), no dark mode.
- Git repo is initialised on `main` with no commits yet.

## Next tasks (priority order)
1. Derived indicators with both sources cited (education units per 1,000 residents), then Explore at UAT level.
2. Commit the Playwright smoke test as an e2e suite (apps/web/e2e). No hosted CI: the owner handles git/CI.
3. Confirm INS licence terms; review OGL-ROU-1.0.
4. God's Eye phases C–D (overlays, street-level points, PMTiles; ADRs first).
5. More datasets: Census 2021 by UAT, dwellings completed, tourism; candidates in 05-gods-eye.md §4.
6. Eurostat flags (provisional/estimated) in tables and tooltips; shareable URL state for Analytics.
