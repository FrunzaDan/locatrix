# History of finished work (Milestone 1 and waves 1–9)

Moved verbatim from `ai_docs/status.md` on 2026-12-03, when status.md was cut down to the current state.
Each entry records what was built, how it was checked and the test counts at the time. Newer entries go at the end.
Per-wave plans and progress: `agent-plan-*.md` in this folder.

## Done (as recorded, 2026-12-02 – 2026-12-03)

- Docs: research, architecture, ADRs 0001–0013, roadmap.
- Pipeline builds 4 real datasets plus geography and county boundaries.
  Unemployment is `partial` because of source gaps and defects.
- Web pages: Dashboard, Explore (choropleth, county ranking, UAT table, trend, GeoJSON/CSV export),
  Datasets (list, detail, JSON/CSV download), Analytics (compare ≤ 6 places, correlation), Data operations.
- Checks passing (`./build-test.sh`, 2026-12-02, after F, G, H and J of wave 2): .NET 238, web 151, Playwright e2e 42
  (1 skipped: needs the public basemap; production build, values read from the published data); lint, format and
  bundle budgets clean.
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
- Benzo(a)pyrene and metals (2026-12-02): 2024 annual means of BaP, As, Cd, Ni (ng/m³) and Pb (µg/m³) per station
  from E1a daily samples, shown when valid days reach the minimum time coverage of 2004/107/EC Annex IV / 2008/50/EC
  Annex I (fixed BaP 33 %, fixed As/Cd/Ni 50 %, indicative 14 %). The 90 % capture of planned samples can't be checked
  (unsampled days are −1). Rated against Annex I / Annex XI values, unchanged in 2030 (red when above: in force today).
  2024: 9/17/19/21/23 stations, all within; BZ-1 BaP and SB-3 Pb hand-checked; 102 series checked by a script.
- Eurostat status flags (2026-12-02, ADR-0009 amendment): optional `flag` column in observations, catalog `flags`
  {code, label, count} with Eurostat's labels; unknown codes → `source.flag_unknown`. Shown in words (`lx-value-flag`)
  in Explore tables + legend, map tooltips, dossier, entity panel, dataset detail; CSVs get `flag`/`flag_meaning`.
  Population 257 `e`; GDP 86 `p`, 42 `b`. Alba (RO121) checked against the live API.
- Analytics state in the URL (2026-12-02): `tab`, `indicator`, `places` (≤ 6; `places=` = none), `x`/`xperiod`/`y`/
  `yperiod`; rewritten in place; bad values fall back with a dismissible "Parts of this link could not be used" notice.
  Helpers in `utils/analytics-url-state.ts`.
- Census 2021 (2026-12-02): `ro-census-2021-uat` (resident population, 0–14, 15–64, 65+ per UAT, INS RPL2021 table
  1.03 from recensamantromania.ro, matched by name) and ratio `ro-census-age-shares` (shares 65+ and 0–14). All 3,181
  UATs matched (3 renames reported); totals equal INS's county and national rows (19,053,815) and table 1.22 by SIRUTA;
  Alba Iulia, Bucharest, Petreu hand-checked. New NuGet ExcelDataReader 3.9.0 (MIT) reads the .xls (owner approved).
  Commercial use allowed: the owner extended the TEMPO decision to the census (2026-12-02).
- Phase D research (2026-12-02): OGL-ROU-1.0 reviewed (Research/06: INS lists TEMPO-Online on data.gov.ro under
  CC BY 4.0); GISCO census grid 2021 confirmed CC BY 4.0 (05 §4.4); IGSU risk-zone FileGDB read and described
  (05 §4.3: floods usable, earthquake and risk levels not), ADR-0017 (own minimal managed FileGDB reader); OSM POI and
  self-hosted basemap prep (05 §9: Protomaps extract 0.65 GB to z14, 1.26 GB to z15; z15 needed for 3D buildings).
- TEMPO wave 2 (2026-12-02): `ro-dwelling-stock` (LOC101B; break 2020/2021 after RPL2021), `ro-vital-events-uat`
  (POP201D/POP206D), `ro-medical-staff-uat` (SAN104B, ownership forms summed), ratios `ro-dwelling-stock-per-capita`
  (stock 31 Dec Y ÷ population 1 Jan Y+1), `ro-vital-rates-uat`, `ro-medical-staff-per-capita`; no direction (not
  clear-cut). County totals reconcile 2015–2025; Alba Iulia, Cluj-Napoca, Rășca checked against live TEMPO queries.
- Census 7.12 (2026-12-02): `ro-census-2021-dwellings` (buildings, dwellings, occupied, rooms, living area) and ratio
  `ro-census-housing-ratios` (dwellings per 1,000 residents, % occupied, m² per resident); sums hold in all columns;
  county rows equal table 7.1.
- ANOFM licence: the 17 OGL-ROU-1.0 packages (Aug 2018, Jan 2019 – May 2020) are published under source `anofm-ogl`
  with the OGL C1 attribution; the licence is read per package from CKAN.
- UAT boundaries as vector tiles (2026-12-02, ADR-0016 amendment): `geo/RO/boundaries-lau.pmtiles` (zoom 0–10,
  coverage-simplified per zoom so shared borders stay shared, 6.9 MB) and `bounds-lau.json` (zoom-to-place), catalog
  `boundaryTiles`; God's Eye and Explore `?level=lau` draw UATs from tiles (country view 232 KB, zoom 9 252 KB instead
  of 1.9 MB gzipped), GeoJSON fallback; export fetches the GeoJSON on demand. All 548 tiles decoded, 3,181 ids.
- OSM street-level layers (2026-12-02, ADR-0018): Geofabrik Romania PBF (data to 2026-12-01) read by our own PBF
  reader; ODbL overlays `osm-pharmacies` (4,067) and `osm-transport-stops` (16,855, one point per boarding place);
  ODbL datasets `ro-osm-pharmacies` and `ro-osm-pharmacies-per-10k` (population by domicile, 1 Jan 2026; no direction).
  Optional artifact `licence` (ratios inherit it); linked OSM attribution on the map; GeoJSON download per overlay;
  personal operator names withheld. Counts match taginfo; 3 elements checked against the OSM API; 3 UATs by hand.
- Self-hosted basemap (2026-12-02, ADR-0019): `Locatrix.Cli basemap` extracts Romania from the Protomaps daily build
  in .NET (z0–15, clipped to 25 km around the country from z10: 896 MB, about a minute, resumable, read back, SHA-256
  in `manifest.json`) plus fonts (OFL) and sprites (MIT) into git-ignored `data/basemap/`. `APP_CONFIG.basemaps[]
  .sources`: self-hosted → OpenFreeMap → boundaries only, each probed once; Light = `white`, Detailed = `light` with 3D
  buildings (OSM heights only). `run.sh` serves it on 4211 (Range/206, CORS), `ng serve` proxies `/basemap`.
- Bad-link notice (2026-12-03, owner decision): shared `lx-link-notice` on Analytics, Explore and God's Eye says
  which link parameters could not be used (unknown layer, period, place, level, overlay…) and what is shown instead.
- Data disclaimer (2026-12-02, owner decision): `lx-data-disclaimer` ("not affiliated with or endorsed by the data
  publishers; data provided as is; computed values marked") in the navigation footer, Datasets list and dataset detail.
- Wave 3 (2026-12-03, Documentation/Roadmap/agent-plan-2026-12-03.md; each regenerated in the real tree byte-identical
  to the agent's; values hand-checked by independent scripts):
  - Floods (ADR-0017): `ro-flood-zones` (1,781,061 IGSU areas, PMTiles z0–9, 9.4 MiB) and `ro-flood-zone-share` (UAT
    shares, raster re-check within 0.03 points). Browser-checked: Danube/Delta draw at z7 and z9.
  - Exams (ADR-0020): `ro-national-evaluation` (EN 2014–2026) and `ro-baccalaureate` (Bac session 1 2014–2026, session 2
    as separate indicators), per UAT/county via the school SIIIR code; < 10 candidates withheld + secondary suppression;
    county from the SIIIR prefix (0 mismatches in 239,786 entries); national values match the Ministry's figures.
  - Local budgets (MDLPA): 10 datasets, UAT and county council, every column, 1999–2014 (OGL-ROU-1.0) and 2024 (CC BY),
    own revenue without income-tax shares; ratios per inhabitant (councils on both populations).
  - County series: DRPCIV vehicles 2012–2025 + cars by age; MS hospital beds 2014–2016/2018/2024; MS yearbook health
    units 1970–2014; CNAS outpatient doctors, family doctors, outpatient incomes; ratios on resident and domicile
    population; electric-car share higher-is-better (ADR-0015 amendment, Reg. (EU) 2023/851).
  - Pipeline: `--only a,b` (several ids, unknown id → exit 2); 3 GiB GC heap cap in `Locatrix.Cli.csproj`; an HTTP
    timeout or empty HTTP 200 fails only that step (`SourceUnavailableException`), empty bodies are never cached.
  - Checks (2026-12-03, without N): `./build-test.sh` green: .NET 425, web 162, e2e 42 (1 skipped: public basemap),
    after fixing the stale analytics-url locator (`lx-link-notice .link-notice`). Full pipeline from scratch under the
    3 GiB cap (`build --out <empty dir>`): exit 0, 16 min, peak RSS 3.25 GB, no failed step; all 50 datasets, 7 overlays
    and geography identical to the published data apart from the version date.
- Wave 3 follow-ups (2026-12-03, owner: "A, split per year, and do the queued round"):
  - Observations over 5 MiB published as `years/<yyyy>.json` + manifest (ADR-0009 amendment); versions unchanged; the
    web app joins the yearly files, the dataset page's JSON is the joined file.
  - Flood tiles: every polygon under MapLibre's 65,535-vertex / 500-ring limits (`FloodTiler.Drawable`, ADR-0016
    amendment: coarser simplification first, cuts last); no vertex warning at z9 in the Delta; archive 9.5 MB.
  - M3: ADR-0021 (local budgets); own revenue without tax shares for 2004–2005; 11 cited renames (88 rows matched);
    national county-council value = sum of the 41 councils; values rounded to 0.01 lei. O3: yearbook signs per INS's
    legend (no value changed); `ro-cnas-family-doctors-per-10k` (no direction: no cited norm). L3: Bac 2015 session 2
    checked and left out (map not one-to-one), Ministry totals match.
  - Checks: `./build-test.sh` green: .NET 440, web 165, e2e 42 (1 skipped). 15 datasets regenerated, all matching the
    agents' content hashes; browser-checked split datasets (manifest + yearly files) and the Delta at z9.
  - Views load only the years they show (owner, same day): manifests carry `coverage` (indicator → level → periods);
    God's Eye, Explore and the correlation panel load one year (budget map 1.6 MB instead of 18 MB); a dossier loads
    each indicator's latest year for the place (about 44 MB instead of 108 MB for the seven split datasets); time series
    load all years. Browser-checked: dossiers of Alba Iulia and Alba match the all-years values on all 133 rows; `./build-test.sh` green (.NET 441, web 176, e2e 42 + 1 skipped).
  - N merged (TEMPO answered again ~06:20): `ro-water-network-uat` (GOS106B), `ro-sewer-network-uat` (GOS110A),
    `ro-health-units-uat` (SAN101B, all 36 categories, 1990–2025, partial: CERNELE unmatched), `ro-hospital-beds-uat`
    (SAN102C), ratios `ro-water-sewer-network-ratios`, `ro-health-units-per-capita`, `ro-hospital-beds-per-capita`;
    `ro-population-uat` (POP107D) back to 1992, so `ro-local-budget-per-capita` now runs from 1999 (47,933 → 167,249
    values). Content hashes identical to N's; spot values recomputed (Alba Iulia 2005 budget per capita 457.36).
  - Dossier search fixed: the first version went back a year at a time where a place had no value, which for sparse
    TEMPO indicators (only communes with a sanatorium are listed) loaded all 31 years of health units (78 MB) and
    failed an e2e test. Manifests now carry `earlier` (places whose last row is before the indicator's last year), so a
    dossier loads its years in one go (179 → 105 MB, 7.8 → 4.4 s for a rural commune; ADR-0009). Browser-checked:
    two dossiers match the all-years latest values on all 325 split-dataset rows; health-units, water/sewer and 1992
    population maps load one yearly file. `./build-test.sh` green (.NET 455, web 176, e2e 42 + 1 skipped).
- Population grid (2026-12-03, ADR-0022): INS's census 2021 1 km grid (GISCO per-country CSV, CC BY 4.0; cells sum to
  19,053,815). `ro-population-grid-uat`: inhabited area (km², %), population-weighted density, residents in cells of
  ≥ 300 / ≥ 1,500 inhabitants (EU 2019/1130 density thresholds only) per UAT, county, country; UATs projected to
  EPSG:3035 (own IOGP formulas), 18,395 border cells shared by area. Checked: independent recomputation within 0.1 for
  five UATs; grid residents per UAT within 2 % of INS's census counts. Map layer `ro-population-grid`: 71,167 inhabited
  cells as tiles z6–10 (5.3 MB), five density classes on a neutral ramp (`style.ordered`, solid layer); GeoJSON is a
  per-class overview (3.9 MB). Browser-checked at country and city zoom; hover shows the cell's residents (Cluj cell
  N2723 E5353: 3,912, as in the source).
- Wave 4 (2026-12-03, agent-plan-2026-12-03b.md):
  - P: UAT ids are `RO_<SIRUTA>` for all 3,181 (SIRUTA's `LAU` column is wrong for 3 rows: `geo.lau_code` info);
    former ids kept as `formerIds` and resolved in God's Eye `place` / Analytics `places` (ADR-0023). Malformed id →
    the geography step fails. TEMPO retries HTTP 5xx; `EurostatFlagTests` cleans up. Full rebuild: only ids changed.
  - Q: every download carries sources, attributions, licences, computed values and the disclaimer (ADR-0025: CSV table
    then `#` rows; JSON top-level members); correlation level from the catalog (`&level=`).
  - R: flags in the compare panel (and its CSV), trend charts, Dashboard KPIs and "Highest …" lists; catalog
    `flags[].seriesBreak` draws GDP's 2012 break (ADR-0009 amendment).
  - S: maps keyboard-usable (one tab stop, Enter, N / P, live region; ADR-0024), table alternatives (Explore
    better/worse column, also in its CSV; God's Eye "Show as table", `?table=1`, bivariate table with both values and
    "Map colour"); axe-core WCAG 2.2 A/AA e2e on every page (`@axe-core/playwright`, MPL-2.0 dev-only, approved).
  - `./build-test.sh` green: .NET 468, web 246, e2e 54 + 1 skipped (14 e2e timeouts under 8 parallel agents passed on
    re-run, unchanged build).
- Small UI/UX tasks (2026-12-03, agent-plan-2026-12-03c.md): new-tab links say so (`lxNewTab`) and no meaning only in
  a `title` (G); a series-break line follows the chart legend and names its places (H); no hard-coded levels or level
  words in the app, plurals and featured datasets in `APP_CONFIG.countryContent` (J); Excel row limit: the dataset
  page warns and offers Excel-sized parts with all notes (M, ADR-0025 amendment; `ro-health-units-uat` 1.8 M rows);
  paginators named after their table with a live region (N); "Copy link" on every page with a view in the URL and a
  "Map keys" help from one key list (K); OSM "none mapped" zeros flagged as coverage gaps, hatched on maps and left out
  of classes and ranks (L, ADR-0027).
- Localisation foundation (T, ADR-0026, `ai_docs/i18n.md`): `$localize`, builds `/en/` and `/ro/`, data served once
  (`finish-build.mjs`), root page and old links, language switch, locale formats, basemap labels in the build's
  language, `npm run i18n:missing`; shell, route titles, formats, flags, verdicts, download credits and paginators
  translated (72 texts). Web 325.
- Romanian localisation of the whole app (wave 6, agent-plan-2026-12-03d.md): every page marked and translated
  (areas `core`, `maps`, `godsEye`, `places`, `datasets`, `data`: 713 of 713 texts); catalog texts in Romanian from
  the pipeline (ADR-0029: `catalog.texts`, step `catalog-texts`, 1,394 of 1,394, 9 in the source's own words), level
  names and counts, categories and the dashboard's headline indicators in the catalog. A missing translation fails the
  build; `build-test.sh` runs `i18n:missing --strict`. "place" = "loc" (localitate for towns, județ for counties).
  `./build-test.sh` green 2026-12-03: .NET 497, web 366, e2e 74 + 1 skipped.
- Correlation examples (2026-12-03, step 1 of the correlation plan): 14 example questions on the correlation tab
  (8 by county, 6 by UAT: cohort EN 2020 → Bac 2024, GDP vs cars / electric share / doctors / unemployment / own-revenue
  share, family-doctor density vs income, size vs spending per head, density vs ageing and exams, ageing vs empty homes
  and deaths, tourism vs own revenue, flood zones vs new dwellings), chosen by scouting r and ρ on the published data;
  "What to look for" box with per-pair caveats; texts in English and Romanian (`data.ro.xlf`, first W-area units).
- Correlation (2D) / Correlation (3D) tabs (2026-12-03, ADR-0028): a written reading on both (trend line per round
  step, R², Spearman ρ, the place that moves r most, outliers named on the chart, crowded axis; "How to read this
  chart"); the 3D tab adds Z (`z/zperiod`), a rotatable echarts-gl scatter, partial r(X,Y | Z), R² from X vs X and Z,
  and 6 three-indicator examples (Z explains part of the link for doctors and EV share; little elsewhere). CSV notes
  carry ρ, the trend line and the 3D numbers.
- Rating colours (2026-12-03, ADR-0015 amendment): one 21-nuance scale dark red → yellow (neutral) → dark green, grey
  = no data, in `palette.ts` (+ CSS custom properties); maps of directed indicators, value bands, flood severity,
  correlation dots, dashboard bars and thumb icons use it. God's Eye: fill 40 % by default, outlines in each place's
  colour. Protected areas drawn in greens (`style.hue = "green"`, set by the pipeline).
- Every map coloured (2026-12-03, ADR-0015 amendment): rates vs the national value, totals vs the average of the
  places shown; green above, yellow below (no red) without a direction; better/worse (red/green) with one.
- Motion (2026-12-03): page transitions, staggered cards and bars, sliding God's Eye panels, softer dropdowns, card
  and button feedback, chart draw-in and hover focus, map fly-to and hover highlight; all off under reduced motion.
- Root `build.sh` (build only), `build-test.sh` (build + all checks and tests) and `run.sh` (dev server on 4210).
- Repository laid out like the sibling repos (ADR-0014): `src/API/LocatrixApi` (Domain, BusinessLogic with
  `Abstractions/`, DataAccess, Cli, Tests), `src/UI` (components/services/interfaces/utils/constants),
  `Documentation/`, `ARCHITECTURE_AND_DESIGN.md`, `.vscode/`, sibling ai_docs set. Published data byte-identical.

## Wave 7 (2026-12-04, roadmap workstream A, agent-plan-2026-12-04.md)

Four agents in APFS clones, merged by the main session; full pipeline rebuild; `./build-test.sh` green: .NET 522, web
416, i18n 789/789, e2e 80 + 1 skipped.
- K2: Explore `?period=&place=` (former ids resolve, bad values → `lx-link-notice`, URL rewritten once loaded); ADR-0024
  amendment ("Map keys" help, `?`); "1 județe" fixed in the dashboard (`catalog.levelCount()`) and in Explore's tables
  (`entityLabelOne`, main session); `formatUtcDate` in `utils/format.ts`.
- Q2: credits (attribution, licence, sources, contents with computed notes, disclaimer; English) as top-level members
  of every observation file, manifest, yearly part and overlay GeoJSON; hashed with the rows (one-time version bump,
  stable after); downloads reuse them on `/en/`; ADR-0025 amendment, ADR-0009 note.
- C: ADR-0030 (values computed in the browser); % change between two periods, log axes, lag control, dot size by
  population, any level with ≥ 3 places, all in the URL.
- R: `ro-local-budget-education-per-pupil`, `-health-per-capita`, `-transfers-per-capita`, `-spending-shares`,
  `-county-council-ratios`, `ro-uat-area` (EPSG:3035 polygon areas; country +0.001 % vs INS AGR101B),
  `ro-population-density`; SCL103D from 1992; dwelling stock 2021 flagged `census_rebased` (series break); ADR-0012
  amendment. Values recomputed by an independent script (Alba Iulia, Cluj-Napoca, Ciugud, Alba, Romania).
- Main session: 3 correlation examples from R's scouting (VAT vs own revenue, health spending vs beds, spending per
  pupil vs exam results); full build 18 min, 66 datasets, no failed step.

## Wave 8 (2026-12-04, roadmap workstream B, agent-plan-2026-12-04b.md)

Four agents in APFS clones, merged by the main session (conflicts in `PipelineRunner.cs`, the ADR README, `api.md`,
`database.md` resolved by hand). Acceptance: a full pipeline build (18 min, peak 3.2 GB, 78 steps, none failed) was
byte-identical to the build before the wave, apart from catalog `generatedAt` and build-report timings/new fields.
- S: dataset spec files (ADR-0031): 10 `tempo-locality`, 2 `eurostat-regional`, 25 `ratio` in
  `Countries/RO/Specs/<category>/`, embedded, strict loader, Romanian inline; `DerivedDatasets.cs` deleted (−614 lines).
- P: country pack (ADR-0032): `ICountryPack`, `RomaniaPack`, boundary sources per level; `RomaniaCountryInfo` gone;
  `MunicipalityOf`, `ByLocalCode`.
- J: JSON Schemas for 9 artifact kinds (ADR-0033), generated by `Locatrix.Cli -- schema`; every published file
  validated in `Locatrix.Tests/Schema`; TS types generated, hand-written interfaces checked (`npm run schema:check`).
- D: `--with-dependents` (default), unchanged boundaries kept (`BoundaryInputs`), `build --changed[=strict]`,
  `--dry-run`, build-report `run`/`sources`/`inputs`/`freshness`, body idle timeout, `RawFile.OpenRead()` (ADR-0034).
- Main session: `HttpsUpgradeRedirectHandler` (Geofabrik now redirects https → http; followed over https only, checked
  live); `schema` in the CLI help.

## Wave 9 (2026-12-04, roadmap workstream C, agent-plan-2026-12-04c.md)

Five agents in APFS clones, merged by the main session; agents' raw downloads copied into the real cache; full
pipeline build (18 min, 140 steps, none failed; only the 4 datasets meant to change got new versions). Data 66 → 124
datasets, 460 → 998 indicators, 8 → 11 overlays, 25 → 29 sources, 341 → 665 MB. Every agent checked its values with
an independent script.
- T: 11 TEMPO UAT datasets (water, gas, heat, streets, green space, migration ×2, marriages/divorces, infant deaths,
  employees, living floor area) + 11 ratios; `ro-dwelling-stock` from 1990 with census breaks 1991/2001/2011/2021;
  `seriesBreaks` (ADR-0031 amendment).
- A: `ro-population-age-uat` (18 groups, men, women, 1992–2026), `ro-population-age-structure`, `ro-uat-land-fund`
  (AGR101B), census 2021 tables 5.29 and 1.06 with ratios; the old "2 % median" area note corrected to 0.46 %.
- E: development regions (NUTS 2) dissolved from the counties (ADR-0035); 16 Eurostat datasets (371 indicators); UI
  drill-down keeps the two finest levels.
- O: `osm-count` kind; hospitals, clinics, doctors, schools, kindergartens, supermarkets, fuel, EV charging per UAT
  with ratios; 3 point overlays; straight-line distance to the nearest hospital and pharmacy (ADR-0036).
- H: ANMCS accreditation and CNAS contracted providers (county) with ratios; INSP 2020–2022 added to
  `ro-ms-hospital-beds-county`.
- Main session: spec-count tests count the files on disk; ADR-0015 amendment listing the 141 new directions.


## Handoff notes moved from ai_docs/handoff.md (2026-12-04, docs diet, wave 11a)

Older sessions' narrative, moved verbatim when handoff.md was cut down to the current session.

### Docs layout (2026-12-03)

- `ai_docs/status.md` is now the current state only. The full log of finished work moved verbatim to
  `Documentation/Roadmap/history.md`. The roadmap was rewritten with workstreams A–F, a wave sequence, owner
  decisions O1–O10 and risks R-01 to R-14.

### Earlier sessions

- 2026-12-04, seventh session: waves 7 (plan 04: Explore link, credits in files, correlation options; ADR-0030),
  8 (plan 04b: spec files, country pack, JSON Schemas, dependents/`--changed`; ADR-0031–0034) and 9 (plan 04c: TEMPO UAT
  matrices, age groups, NUTS 2 regions, OSM counts and distance, health lists; ADR-0035, 0036). Before merging, copy
  each agent clone's `data/raw` into the real cache (`rsync -a --ignore-existing`) so the full build does not
  download again.

- 2026-12-03, sixth session: wave 6 (agent-plan-2026-12-03d.md) merged — X (ADR-0029 catalog texts), GE, U, V, W1,
  W2; data rebuilt; missing translations are a build error; `./build-test.sh` green (.NET 497, web 366, e2e 74 + 1
  skipped). Another session (rating colours, motion) worked in the same tree meanwhile; its files merged cleanly.
- 2026-12-03, fifth session. All work in the working tree, uncommitted. Plans and progress:
  Documentation/Roadmap/agent-plan-2026-12-03b.md (wave 4: P ids, Q download credits, R flags, S accessibility) and
  agent-plan-2026-12-03c.md (wave 5: T localisation foundation; small UI tasks G, H, J, K, L, M, N).
- Wave 4 merged, full pipeline rebuilt (UAT ids `RO_<SIRUTA>`, former ids kept), `./build-test.sh` green (.NET 468,
  web 246, e2e 54 + 1 skipped; 14 load timeouts passed on re-run).
- Wave 5 merged: T (ADR-0026, `/en/` + `/ro/`, 72 texts translated), G (new-tab links, no title-only meaning), H (break
  line follows the legend), J (levels from the catalog, `APP_CONFIG.countryContent`), K (copy link, map keys help),
  L (ADR-0027 coverage gaps; OSM pharmacies rebuilt), M (Excel parts, ADR-0025 amendment), N (named paginators).
  Web 325 after the merges; the full `./build-test.sh` run is recorded in the plan's progress.
- Merge tooling (session scratchpad, gone after a reboot): `merge-agent.sh <clone>` (BASE=<base clone>), diff3 per
  file, skips `public/data`. Each agent's base clone must be taken at the moment its clone is taken.
- Machine load: eight agents at once pushed the load average to ~90 and made e2e time out; run e2e when they finish.

