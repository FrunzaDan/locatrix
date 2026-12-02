# Status (updated 2026-12-02)

## Done (Milestone 1 scaffold, verified)
- Docs: research, architecture, ADRs 0001–0013, roadmap.
- Pipeline builds 4 real datasets plus geography and county boundaries.
  Unemployment is `partial` because of source gaps and defects.
- Web pages: Dashboard, Explore (choropleth, county ranking, UAT table, trend, GeoJSON/CSV export),
  Datasets (list, detail, JSON/CSV download), Analytics (compare ≤ 6 places, correlation), Data operations.
- Checks passing (`./build-test.sh`, 2026-12-02): .NET 147, web 76, Playwright e2e 31 (production build, values read from the
  published data); lint, format and bundle budgets clean.
- God's Eye tab, phase A (Documentation/Research/05-gods-eye.md): every county-level indicator as a fill layer,
  Light/Detailed (3D buildings) OpenFreeMap basemaps, place dossier with ranks and CSV, state in the URL.
  Verified in a real browser (Playwright, WebGL via SwiftShader), desktop and mobile.
- God's Eye phase B: UAT polygons from the ANCPI feature service (ADR-0011, Bucharest sectors merged), county →
  UAT fill switch at zoom 8 with the other level as outlines, search over counties and UATs, UAT dossier with
  ranks among 3,181 UATs; new dataset `ro-school-network` (education units per UAT). Browser-verified.
- Derived datasets (ADR-0012): `ro-education-per-capita` (education units per 1,000 inhabitants), formula
  shown in the dossier, Explore and dataset detail. Values checked by hand against both inputs.
- Explore at UAT level (`?level=lau`): county borders over the UAT fill, table filter, municipality rank.
- God's Eye phase C: overlays (ADR-0013) for protected areas (MMAP GeoPackage), ANM weather stations (2025
  climate computed from daily data), ANPM air-quality stations (dataflow D 2024) and USGS earthquakes (USGS-
  authored events only); dataset `ro-protected-area-share` (UAT polygon overlay; Natura 2000 = 22.8 % of
  the country); bivariate 3 × 3 mode (`?compare=`). Values hand-checked; browser-verified.
- Air-quality measurements: 2024 PM10/PM2.5/NO2 annual means, PM10 days above 50 µg/m³ and data capture per
  station from dataflow E1a (Directive 2008/50/EC 90 % rule); overlays can be coloured by a measure
  (`style.measures`, `?measures=<overlay>:<property>`). Checked against an independent script. Means are
  rated (green/amber/red, icon + label) against today's EU limits and the 2030 ones (Directive 2024/2881).
- Ozone (2026-12-02): days with a maximum daily 8-hour mean above 120 µg/m³ per station (2024), by Directive
  2008/50/EC Annex VII (8-hour and summer-month rules), rated against 18 days (2030) and 25 (today); one year,
  not the legal 3-year average (said in the notes). 19 stations; B-8 and BV-6 checked by an independent script.
- SO2, CO, benzene (2026-12-02): SO2 annual mean, hours above 350, days above 125 and 50 (2030); CO highest daily
  8-hour mean (mg/m³) and days above 4 (2030); benzene annual mean; Annex XI + 2030 values, 90 % rule. 2024: all
  qualifying SO2 (19) and CO (13) stations within every limit; no benzene series reaches 90 %. MM-3 CO hand-checked.
- Overlay property groups (ADR-0013 amendment): the station card leaves out pollutants with no value or capture
  (MM-3: 25 → 11 rows) and names listed pollutants without measurements ("No 2024 values for", 79 stations).
- INS reuse request sent by the owner on 2026-12-02 (Documentation/Research/06-ins-reuse-request.md); awaiting the reply.
  TEMPO marked commercial-use allowed on the owner's decision (2026-12-02; R-03 mitigated); attribution
  "Source: INS (www.insse.ro), TEMPO-Online". Owner's evidence (an AI search summary) recorded in 06.
- TEMPO datasets (2026-12-02): `ro-dwellings-completed` (LOC104B), `ro-tourism-uat` (TUR104E/TUR105E, partial:
  2025 Alba/Tulcea locality revisions), `ro-school-population` (SCL103D), ratios `ro-dwellings-per-capita` and
  `ro-tourism-intensity`. Spot values checked against direct TEMPO queries; ratios recomputed by hand.
- Better/worse colours (ADR-0015): catalog `direction` on GDP per inhabitant, unemployment rates, dwellings per
  1,000; maps diverge around the national value (blue better, red worse), legend/tooltip/panel/dossier say it in
  words; ranks follow the direction ("best of 42" / "highest of 42"). Palette validated (dataviz script);
  screenshots checked for Explore, God's Eye, municipality level.
- God's Eye phase D groundwork (2026-12-02, ADR-0016): vector tiles as PMTiles written in .NET (`Tiles/`: MVT
  encoder, tiler with per-zoom simplify + buffered clip, PMTiles v3 writer; no new NuGet), optional `overlay.tiles`
  in the contract, `pmtiles` protocol in the map. Protected areas now drawn from tiles (zoom 0–11, 5.9 MB archive,
  ~3 m detail; country view 212–328 KB instead of the 1.2 MB GeoJSON). Checked by the reference JS readers (all
  5,580 tiles decode), e2e (206 Range reads, no GeoJSON fetch, hover names a containing site) and screenshots.
- Root `build.sh` (build only), `build-test.sh` (build + all checks and tests) and `run.sh` (dev server on 4210).
- Repository laid out like the sibling repos (ADR-0014): `src/API/LocatrixApi` (Domain, BusinessLogic with
  `Abstractions/`, DataAccess, Cli, Tests), `src/UI` (components/services/interfaces/utils/constants),
  `Documentation/`, `ARCHITECTURE_AND_DESIGN.md`, `.vscode/`, sibling ai_docs set. Published data byte-identical.

## Known issues / limitations
- The UAT boundary file is 1.9 MB gzipped (loaded on demand); can move to tiles now (ADR-0016), keeping feature-state.
- Tile archives are binary files in git (protected areas 5.9 MB, replaced on each change). The production host must
  answer Range requests with 206 (checked: e2e server, `ng serve`; not yet: the real host, not chosen).
- INS's written reply on TEMPO reuse is pending (R-03, mitigated). The TEMPO API is undocumented (R-01).
- `ArtifactPublisher.RomaniaCountryInfo` hard-codes the country name. Move it to a country registry
  before adding a second country.
- No dark mode. The owner handles git and CI; `./build-test.sh` runs every check locally.
- Offline (basemap blocked) MapLibre logs "Unable to perform style diff" once while falling back to boundaries.

## Next tasks (priority order)
1. INS reply (R-03): file it and adjust wording/terms per step 4 of Documentation/Research/06; review OGL-ROU-1.0.
2. God's Eye phase D, first street-level layer on the tiles of ADR-0016. Owner decisions first: POIs from OSM
   (ODbL, separate artifact) or Overture Places (CDLA-Permissive-2.0); host for a self-hosted basemap extract.
   No-decision candidates: risk zones (CC BY 4.0, needs a FileGDB reader: ADR), GISCO grid once its licence is confirmed.
3. More datasets and ratios: Census 2021 by UAT, other TEMPO series; candidates in 05-gods-eye.md §4.
4. Benzo(a)pyrene and metals on the air-quality overlay (Directive 2004/107/EC; read the annexes first).
5. Eurostat flags (provisional/estimated) in tables and tooltips; shareable URL state for Analytics.
