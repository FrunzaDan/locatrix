# Status (updated 2026-12-02)

## Done (Milestone 1 scaffold, verified)
- Docs: research, architecture, ADRs 0001–0010, roadmap.
- Pipeline builds 4 real datasets plus geography and county boundaries.
  Unemployment is `partial` because of source gaps and defects.
- Web pages: Dashboard, Explore (choropleth, county ranking, UAT table, trend, GeoJSON/CSV export),
  Datasets (list, detail, JSON/CSV download), Analytics (compare ≤ 6 places, correlation), Data operations.
- Checks passing: .NET 46 tests, web 27 tests, lint clean, production build within budgets, npm audit clean,
  and a Playwright smoke run of all pages against the production build.
- Root `build.sh` (all checks, verified passing) and `run.sh` (dev server on 4210, verified),
  following the sibling repos' script conventions; root `.editorconfig`; Prettier and dotnet format clean.

## Known issues / limitations
- The map has counties only; there are no UAT boundaries yet.
- INS TEMPO commercial terms are unconfirmed (R-03). The TEMPO API is undocumented (R-01).
- `ArtifactPublisher.RomaniaCountryInfo` hard-codes the country name. Move it to a country registry
  before adding a second country.
- No e2e suite in the repo (the smoke test was ad hoc), no dark mode.
- Git repo is initialised on `main` with no commits yet.

## Next tasks (priority order)
1. God's Eye tab, phases A–B (docs/research/05-gods-eye.md): one zoomable OSM map of every indicator,
   then UAT polygons from the ANCPI FeatureServer (SIRUTA codes, CC BY 4.0, verified).
2. Commit the Playwright smoke test as an e2e suite (apps/web/e2e). No hosted CI: the owner handles git/CI.
3. Confirm INS licence terms; review OGL-ROU-1.0.
4. God's Eye phases C–D (overlays, street-level points, PMTiles; ADRs first).
5. More datasets: Census 2021 by UAT, dwellings completed, tourism; candidates in 05-gods-eye.md §4.
6. Eurostat flags (provisional/estimated) in tables and tooltips; shareable URL state for Analytics.
