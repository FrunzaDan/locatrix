# correlations: joining and overlapping Locatrix data (research and design, 2026-12-04)

Method: read `src/UI/public/data/catalog.json` (generated 2026-12-04T09:12, 124 datasets, 11 overlays, 29 sources), every
dataset's `observations.json` / `years/*.json` (per-level periods and place counts computed with a script in
`(session scratchpad, not kept)/correlations/`), `ai_docs/web-analytics.md`,
`src/UI/src/environments/correlation-templates.ts`, and the research notes education-health.md, public-money.md,
environment-hazards.md, transport-infra.md, live-transport.md (discovery.md: see the end). No web browsing.
Ids below are `datasetId/indicatorId`; "lau" = UAT, "nuts3" = county. Periods marked ✓ were checked in the published files
for that level; anything from a candidate source is marked **(cand.)** and is not in the catalog.
The figures in §3 are measured on the published files for planning only; they are not for display (the app asks and points).

## 0. Key findings
- Locatrix already has the tool: Analytics → Correlation 2D/3D (r, ρ, R², % change axes, log, lag ≤ 10 years, dot size by
  population) and 22 example templates (16 2D + 6 3D). The gain is more joins and better-chosen examples, not a new chart.
- Almost everything already shares one key: SIRUTA (`RO_<siruta>`) at lau and the NUTS 3 code at county. The weak joins are
  (a) overlays without a `uat` property (`air-quality-stations`, `weather-stations`, `earthquakes`, `osm-transport-stops`),
  (b) candidate sources keyed by CUI or by place **names** (procurement, EU projects, rail stations, ANCOM).
- The largest silent inconsistency is the denominator: population by domicile (INS) is 22.14 M vs 19.05 M census residents
  in 2021 (lau r = 0.999 but the gap varies: median 7 %, 217 UATs over 20 %, 490 negative). Every per-capita view inherits it.
- Small-number noise dominates lau rates: 1,328 of 3,181 UATs had fewer than 20 live births in 2024; 844 UATs have
  under 2,000 inhabitants (2025). Several lau series exist only for subsets (hospital beds 768 UATs, streets and green
  space 320 towns, gas 1,072–1,088, tourism 1,549) so a lau scatter there is a selected sample.
- Local budgets jump from 2014 to 2024 (no 2015–2023): any "change" or lag view on budgets spans that gap.

## 1. Joins

### 1a. Keys already in the catalog
| Key | Datasets that carry it | How it is joined | Caveat |
|---|---|---|---|
| SIRUTA UAT (`RO_<siruta>`), edition SIRUTA 2026-S1 | every `ins-tempo` lau dataset, census 2021, local budgets (`mdlpa-*`), `ro-school-network`, exams (`ro-baccalaureate`, `ro-national-evaluation` via school SIRUTA), `ro-uat-area` | direct id | old UATs remapped (ADR-0023); Bucharest sectors merged; "partial" status = some places/years missing |
| UAT polygon (ANCPI) | OSM counts (`ro-osm-*`), `ro-flood-zone-share`, `ro-protected-area-share`, `ro-population-grid-uat`, `ro-osm-health-distance` | point-in-polygon / area overlay | OSM point counts depend on mapping effort |
| NUTS 3 code (RO111…) | Eurostat (`ro-gdp-nuts3`, `ro-gva-nuts3`, `ro-employment-nuts3`, `ro-population-*-nuts3`), `ro-registered-unemployment`, `drpciv` vehicles, CNAS, MS, ANMCS | county name/code → code | county-only: 42 points per scatter |
| NUTS 2 | Eurostat income, poverty, LFS, R&D, life expectancy | code | 8 points: a scatter is anecdotal (tool needs ≥ 3) |
| 1 km grid (EPSG:3035) | `ro-population-grid` overlay, `ro-population-grid-uat`, `ro-osm-health-distance` | cell centre → UAT | cells shared at borders count RO residents only |
| Overlay point → UAT | `osm-schools`, `osm-hospitals`, `osm-pharmacies`, `osm-fuel-charging` carry `uat` | property | `air-quality-stations`, `weather-stations` (name only), `earthquakes`, `osm-transport-stops` have **no `uat`**: need a point-in-polygon step to be joined |

### 1b. Joins the candidate sources enable
| Bridge | From → to | Route | Effort / risk |
|---|---|---|---|
| CUI → UAT (cand.) | SEAP `achizitii-publice-*` authority CUI → SIRUTA | MF `listaentitatipublice` (CUI, county, "UAT pe raza căreia…" by **name**) → name+county match to SIRUTA | 85 % of authority CUIs found (2025 Q3, public-money.md); name match not run |
| CUI → school (cand.) | SEAP authority CUI → school unit | `retea-scolara` has `Cod fiscal` for 7,067 PJ rows + SIRUTA | per-school procurement; already read file, new column |
| SIIIR → SIRUTA | exam results → UAT | already used | — |
| Locality name → UAT (cand.) | MIPE `proiecte-contractate` (Județ, Localitate), ANCOM locality lists, ANFP list | SIRUTA has villages with a parent UAT (SIRSUP): match the village, then roll up | names repeat within a county (e.g. many "Valea…"): report ambiguous matches |
| Station code → coordinates → UAT (cand.) | rail timetable XML (OGL-ROU-1.0) → GTFS exporter `stops.txt` (1,695 stops) | code match, then point-in-polygon | exporter coordinate origin not verified (transport-infra.md) |
| Polyline → UAT (cand.) | CESTRIN `ProgramConstructie` (228 sections), CNAIR noise-map roads (299 sections, traffic) | length of line inside each UAT/county | no licence text on CESTRIN |
| Point → UAT (cand.) | NASA FIRMS, EMSC/USGS quakes, CESTRIN parking/fuel points, ms.ro hospital coordinates | point-in-polygon on ANCPI UATs | FIRMS/EMSC also include neighbours (bbox) |
| Raster → UAT (cand.) | ANM 1 km grid, CORINE, RO-ADAPT (already per UAT; `ID` = SIRUTA **not verified**) | zonal mean/share; or population-weighted with the 1 km census grid | ANM grid 0.01°, census grid EPSG:3035: resample |

## 2. Cross-dataset views (questions for Analytics → Correlation; texts must ask, never answer)

### 2a. From the published catalog only (all ids and periods ✓; none duplicates the 22 existing templates)
| # | Question | X | Y | Z / option | Level | Periods ✓ | Why interesting / watch |
|---|---|---|---|---|---|---|---|
| 1 | Do places with shrinking pupil numbers keep as many school units? | `ro-education-per-capita/education_units_per_1000` 2025-2026 | `ro-school-population/pupils_preuniversity` % change 2015→2025 (`yfrom=2015`) | — | lau | 2025-2026 snapshot; 1992–2025 | closures vs demography; units include attached structures (AR) |
| 2 | Do older counties have more hospital beds? | `ro-population-age-structure/share_65_plus` 2025 | `ro-hospital-beds-per-capita/hospital_beds_per_1000` 2025 | Z `ro-gdp-nuts3/gdp_per_inhabitant` 2024 | nuts3 | 1992–2026; 1992–2025 | lau has beds in 768 UATs only: keep county |
| 3 | Are older villages farther from a hospital? | `ro-census-age-shares/share_65_plus` 2021 | `ro-osm-health-distance/hospital_beyond_20km_share` 2026 | Z `ro-population-grid-uat/population_weighted_density` 2021 | lau | 2021; 2026 | straight line, OSM hospitals (see §3) |
| 4 | Do people leave places with weak own revenue, years later? | `ro-local-budget-per-capita/own_revenue_per_capita` 2014 | `ro-domicile-migration-rates/domicile_departures_per_1000` (lag 1…10) | `lag=` | lau | 2004–2014, 2024; 1992–2025 | lag tool fits: Y has every year to 2025 |
| 5 | Did EU-project spending come before sewer growth? | `ro-local-budget-spending-shares/eu_projects_expenditure_share` 2014 | `ro-water-sewer-network-ratios/sewer_network_km_per_1000` % change 2014→2024 | — | lau | 2009–2014, 2024; 1992–2025 (1,807 UATs) | sewer only where a network exists |
| 6 | Does capital spending show in modernised streets? | `ro-local-budget-spending-shares/capital_expenditure_share` 2024 | `ro-urban-streets-ratios/streets_modernised_share` 2024 | — | lau | 1999–2014, 2024; 1990–2025 (320 towns) | towns only |
| 7 | Where are new homes built: where the jobs are? | `ro-employees-per-capita/employees_per_1000` 2024 | `ro-dwellings-per-capita/dwellings_completed_per_1000` 2024 | Z `population_weighted_density` 2021 | lau | 1992–2024; 2015–2025 | suburbs vs job centres (commuting) |
| 8 | Do counties that build more homes have more children? | `ro-dwellings-per-capita/dwellings_completed_per_1000` 2024 | `ro-fertility-nuts3/total_fertility_rate` 2024 | — | nuts3 | 2015–2025; 2014–2024 | |
| 9 | Do protected landscapes draw tourists? | `ro-protected-area-share/protected_area_share` 2025 | `ro-tourism-intensity/tourist_nights_per_1000` 2025 | — | lau | 2025; 2015–2025 (1,549 UATs) | tourism missing where < 5 bed places |
| 10 | Do chargers follow electric cars or come first? | `ro-registered-vehicles-ratios/electric_car_share` 2025 | `ro-osm-fuel-charging-per-10k/ev_charging_stations_per_10000` 2026 | — | nuts3 | 2015–2025; 2026 | OSM completeness |
| 11 | Do richer counties drive newer cars? | `ro-gdp-nuts3/gdp_per_inhabitant` 2023 | `ro-passenger-cars-age-shares/cars_over_20_share` 2023 | — | nuts3 | 2012–2024; 2012–2023 | |
| 12 | Did places that lost people stay out of flood zones? | `ro-flood-zone-share/flood_zone_share` 2017 | `ro-population-uat/population_domicile` % change 2017→2025 | — | lau | 2017; 1992–2026 | flood map valid to 2027-02 |
| 13 | Does density cost green space? | `ro-population-grid-uat/population_weighted_density` 2021 | `ro-urban-green-space-ratios/green_space_m2_per_inhabitant` 2021 | — | lau | 2021; 1993–2025 (320 towns, lau only) | |
| 14 | Family doctors and infant deaths | `ro-medical-staff-per-capita/family_doctors_per_1000` 2024 | `ro-infant-mortality-uat/infant_deaths_per_1000_live_births` 2024 | — | nuts3 | 2015–2025; 2015–2025 | never at lau (tiny counts) |
| 15 | Do places that attract people from other counties have jobs? | `ro-census-2021-birthplace-shares/born_in_other_county_share` 2021 | `ro-employees-per-capita/employees_per_1000` 2021 | — | lau | 2021; 1992–2024 | |
| 16 | Is emigration higher where many residents are absent? | `ro-domicile-migration-rates/emigrants_per_1000` 2021 | derived D1 "domicile–resident gap" 2021 | — | lau | 1994–2025; 2021 | only official emigrations are registered |
| 17 | Does piped gas keep homes off district heating? | `ro-natural-gas-per-capita/gas_supplied_household_m3_per_inhabitant` 2025 | `ro-heat-distributed-per-capita/heat_distributed_gcal_per_inhabitant` 2025 | — | lau | 2000–2025 (1,088); 1993–2025 (369) | overlap of subsets small: say n |
| 18 | Do local health budgets follow outpatient doctors? | `ro-local-budget-health-per-capita/health_spend_per_capita` 2024 | `ro-cnas-outpatient-doctors-per-10k/outpatient_doctors_per_10000` 2024-Q4 | — | nuts3 | 2006–2014, 2024; 2021-Q1–2026-Q2 | annual vs quarter: X and Y periods are set separately (`xperiod`/`yperiod`), as the existing CNAS template does; no lag |

### 2b. After a join step on existing sources (no new source) or a candidate source
| # | Question | X | Y | Level | Period overlap | Needs |
|---|---|---|---|---|---|---|
| 19 | Do towns heated with gas have cleaner air than towns without? | `ro-natural-gas-per-capita/gas_supplied_household_m3_per_inhabitant` 2024 | `air-quality-stations` `pm10Mean` 2024, joined to its UAT | lau (≈ stations' UATs) | 2024 ✓ both | point-in-polygon for stations; n small (≤ 185 stations) |
| 20 | Procurement per inhabitant vs what the budget says it spent | SEAP contracts per UAT 2024 **(cand.)** ÷ population | `ro-local-budget-per-capita/expenditure_per_capita` 2024 | lau | only 2024 overlaps (SEAP 2022–2026, budgets 2014→2024) | CUI bridge; contract value ≠ payment |
| 21 | EU money: project lists vs budget lines | MIPE `proiecte-contractate` POR "Plăți către beneficiari" per UAT, cut-off 2025-08 **(cand.)** | `ro-local-budget-uat/local_budget_eu_projects_expenditure` 2024 | lau | cumulative vs one year: use as a consistency map, not r | name match |
| 22 | Fire detections where farmland or forest dominates | FIRMS VIIRS detections per km² 2012–2025 **(cand.)** | `ro-uat-land-fund/arable_land` ÷ `total_area` 2014 (derived) and `ro-protected-area-share/protected_area_share` 2025 | lau | land fund stops 2014; CORINE 2018 better (cand.) | point-in-polygon; stubble burning dominates |
| 23 | Who will live through the hot days? | RO-ADAPT `txge35` p50 2041–2060, RCP4.5 **(cand.)** | `ro-population-age-structure/share_65_plus` 2026 | lau | projection vs today: label "modelled" | ID = SIRUTA check |
| 24 | Drier seasons where farming matters most | RO-ADAPT consecutive dry days **(cand.)** | `ro-uat-land-fund/arable_land` share 2014 (derived); county: `ro-employment-nuts3/employed_a` ÷ `employed_total` 2023 (derived) | lau / nuts3 | 2014 / 2023 vs 1971–2100 | |
| 25 | Earthquakes and old buildings | USGS/EMSC M ≥ 4 epicentres per county 1990–2025 **(cand. join of `earthquakes`)** | census 2021 dwellings built before 1963 / 1977 **(not in catalog**, see cadastre-land) | nuts3 | 2021 | epicentre ≠ shaking (Vrancea depth): show as a map pair, not a scatter |
| 26 | Rail service and leaving | trains per day per UAT, timetable 2026-27 **(cand.)** | `ro-domicile-migration-rates/domicile_departures_per_1000` 2025; `ro-population-uat` % change 2011→2026 | lau | timetable is 2026-27 only | station→UAT |
| 27 | Pupils per teacher and results | `cadre_didactice_24-25` teachers per county **(cand.)** with `ro-school-population/pupils_preuniversity` 2024 (derived) | `ro-national-evaluation/en_mean_average` 2025 | nuts3 | 2024-25 school year | school year ↔ calendar year mapping |
| 28 | Motorway opened, then jobs | CESTRIN km opened by year per county **(cand.)** | `ro-employment-nuts3/employed_total` % change | nuts3 | `an_deschidere` vs 2000–2024 | lag view; no licence text |

## 3. Overlap and consistency checks (same thing, two sources; measured on published files 2026-12-04)
| Thing | Source A | Source B | Level, period | Measured | Reading / use |
|---|---|---|---|---|---|
| Schools | `ro-school-network/education_units` (ministry) 17,433 units; 6,726 legal entities | `ro-osm-schools/schools`+`kindergartens` 5,715 | lau, 2025-26 vs 2026 | r 0.97; 1,623 UATs ministry > 0, OSM 0; 87 UATs OSM > ministry; 1 UAT OSM > 0, ministry 0 | the 87 are the stale-point candidates (Cisnădioara case): build-report list |
| Hospitals | `ro-health-units-uat/hospitals` (INS) 559 (2025) | `ro-osm-health-facilities/hospitals` 872 (2026); `ro-ms-hospital-beds-county/hospitals` 329 (2024; INS 2024: 558) | lau / nuts3 | lau r 0.93; 146 UATs OSM-only, 46 INS-only; MS vs INS nuts3 r 0.96 | scopes differ (MS network vs all incl. private; OSM tags clinics as hospital): say which |
| Hospital beds | `ro-hospital-beds-uat/hospital_beds` 136,682 | `ro-ms-hospital-beds-county/hospital_beds` 116,828 | nuts3, 2024 | r 0.997 | scope gap ≈ 20 k beds: document, not "error" |
| Pharmacies | INS `ro-health-units-uat/pharmacies` 8,485 (2025) | OSM 4,067 (2026); CNAS contracted providers 2,392 (2025) | lau / nuts3 | lau r 0.98; 1,369 UATs INS > 0, OSM 0; CNAS vs INS r 0.57 | OSM undercounts rural; CNAS counts contracts (firms), not shops |
| Family doctors | `ro-medical-staff-uat/family_doctors` 12,600 | `ro-cnas-family-doctors/family_doctors_full_quarter` 9,082 | nuts3, 2024 vs 2024-Q4 | r 0.95 | "full quarter" definition |
| Population | INS domicile 21.75 M (2025); 22.14 M (2021) | Eurostat 19.04 M (2025); census residents 19.05 M (2021) | nuts3 / lau | r 0.99 / 0.999 | denominator choice (§5) |
| Births / deaths | INS by domicile 157,270 / 245,698 | Eurostat 143,637 / 244,575 | nuts3, 2024 | r 0.994 / 1.0 | births differ by concept (domicile vs residence) |
| Employment | INS average employees 5.09 M | census employed 7.69 M | lau, 2021 | r 0.997 | employer seat vs residence; not a check, a commuting signal (D3) |
| Unemployment | ANOFM registered rate 2021-12 | census `unemployed_share_of_active` 2021 | nuts3 | r 0.68 | registered ≠ ILO-like census: good teaching example |
| Dwellings | census conventional 9,929,935 | INS stock 9,930,134 | lau, 2021 | r 1.0 | INS rebased on census: not independent |
| Area | ANCPI polygons 238,394 km² | INS land fund 2014 238,390.71 km² | lau | r 0.992 | per-UAT differences = boundary edits |
| Candidates | USGS vs EMSC events (bbox from 1998; EMSC 8,103 vs USGS 1,576 since 1990, different thresholds); ANM 1 km grid vs `weather-stations` / `anm-climate`; RO-ADAPT historical vs ANM observed; ANPM vs RNMCA stations; CESTRIN fuel/EV points (2020) vs `osm-fuel-charging`; GTFS stations vs `osm-transport-stops` kind=train; ms.ro coordinates vs `osm-hospitals`; MIPE vs budget EU lines | | | not measured | each as a build-report finding first |

## 4. Derived indicators that need no new source (ratio specs, ADR-0012; or browser-computed, ADR-0030)
| # | Indicator | Formula (inputs ✓) | Level, periods | Note |
|---|---|---|---|---|
| D1 | Absent-population share | (`ro-population-uat/population_domicile` − `ro-census-2021-uat/resident_population`) ÷ domicile × 100 | lau, 2021 | median 7 %, p90 18 %, 490 UATs negative; key context for every per-capita value |
| D2 | Natural change per 1,000 (lau) | `ro-vital-rates-uat/live_births_per_1000` − `deaths_per_1000` | lau, 2015–2025 | Eurostat has it only at nuts3; pool 3 years for small UATs |
| D3 | Jobs per employed resident | `ro-employees-uat/employees_average` ÷ `ro-census-2021-activity/employed_population` | lau, 2021 | median 0.22, 73 UATs > 1 (job centres); employer-seat effect |
| D4 | Net domicile migration per 1,000 | `domicile_arrivals_per_1000` − `domicile_departures_per_1000` (+ residence pair) | lau, 1992–2025 | |
| D5 | Enrolment by domicile | `ro-school-population/pupils_preuniversity` ÷ (`age_5_9`+`age_10_14`+`age_15_19`) | lau, 1992–2025 | median 0.45: pupils study where the school is; a commuting-to-school map |
| D6 | Pupils per education unit | `school_population` 2025 ÷ `ro-school-network/education_units` 2025-2026 | lau | one school year only |
| D7 | Ageing index | `share_65_plus` ÷ `share_0_14` × 100 | lau, 1992–2026 | |
| D8 | Beds per hospital | `hospital_beds` ÷ `hospitals` (`ro-health-units-uat`) | lau/nuts3, 1995–2025 | size of units |
| D9 | OSM completeness ratio | OSM count ÷ official count (schools, hospitals, pharmacies) | lau, latest | data-quality layer; better in the build report than as a public "value" |
| D10 | Net dwelling change not explained by completions | Δ`dwellings_stock` − `dwellings_completed` | lau, 2015–2025 | demolitions/reclassification; small UATs noisy |
| D11 | Agriculture's share of GVA / employment | `gva_eur_a` ÷ `gva_eur_total`; `employed_a` ÷ `employed_total` | nuts3, 2000–2024 / 2000–2023 | |
| D12 | Arable / forest / built-up share of land | land-fund line ÷ `total_area` | lau, 1990–2014 (forest, built-up 2010–2014) | frozen at 2014 |
| D13 | Residents in flood zones, protected areas, ≥ N km from a school | census grid × IGSU / MMAP polygons / OSM schools (same method as `ro-osm-health-distance`) | lau, 2021 grid | new computation on existing sources; better than area shares (people, not km²) |
| D14 | Earthquakes / air stations / stops per UAT | point-in-polygon of `earthquakes`, `air-quality-stations`, `osm-transport-stops` | lau/nuts3 | unlocks #19 and stop density per 1,000 |
(Per inhabitant and per km² of a sum indicator are already browser views; don't duplicate them as datasets.)

## 5. Pitfalls (what the "Reading this chart" text and templates should keep pointing at)
- **Ecological fallacy:** a UAT pattern says nothing about the people in it (older UATs farther from hospitals ≠ old people are).
- **MAUP / level:** r at 42 counties and at 3,181 UATs can differ in sign; offer both levels, say which is shown. Bucharest
  and Ilfov dominate county scatters (the "influential place" reading exists: keep it).
- **Different years:** census 2021, flood map 2017, protected areas 2025, OSM 2026, land fund ≤ 2014, budgets 2014 → 2024.
  Every template must name both periods; the % change between 2014 and 2024 budgets spans ten years of missing data.
- **Denominators:** domicile vs resident (§3, D1) can create or hide a pattern; two per-capita indicators that share the
  same denominator correlate spuriously (Pearson's "spurious correlation of ratios") — warn when X and Y share it.
- **Small numbers:** 1,328 UATs < 20 births (2024); infant mortality, death rates, beds per 1,000 at lau swing by chance.
  Use county, pool years, or size dots by population (option exists) and show n.
- **Selected subsets:** lau series that exist only for towns or network UATs (320, 768, 1,072, 1,549 places) are not "all UATs";
  a missing value is not zero.
- **Measurement of the measurer:** OSM counts follow mapping effort, which follows urbanity and wealth; correlating OSM
  counts with income partly measures mappers. Seat effects: employees, procurement and CNAS contracts sit where the
  employer/authority/firm is registered.
- **Modelled vs observed:** RO-ADAPT is a projection (scenario, model spread p01–p99); never plot it as if measured.
- **Money in nominal lei** across 1999–2024 (no deflator in the catalog; Eurostat HICP would be one) — % changes of
  money over many years mostly show inflation.
- **Many pairs:** 998 indicators give ~500,000 pairs; some will be strong by chance. Templates are curated questions;
  the free picker should keep ρ and n visible. Lag search over 21 k values (|k| ≤ 10) adds the same risk.
- **Correlation ≠ cause; no result statements:** the texts ask ("Do places that…?") and point at confounders (density,
  age, county), as the existing templates do.

## 6. Recommendations
1. **Add 10–12 templates from §2a (no new data)**: #1, 3, 4 (lag), 5, 7, 9, 12, 14, 15 and #2/#7 as 3D. First step: add the
   entries to `correlation-templates.ts` (ids, periods above) with ask-only texts and one confounder each; e2e opens each.
2. **Consistency as a feature, in the build report first**: publish §3 checks (schools, hospitals, pharmacies, population,
   births) as named findings with counts; then a "two sources" view on the place page. First step: a pipeline check step
   that joins `ro-school-network` with `ro-osm-schools` per SIRUTA and lists the 87 UATs where OSM > ministry.
3. **Close the join gaps before new sources**: point-in-polygon `uat` for the four overlays without it (D14) and the
   grid-based exposure counts (D13); then the CUI → SIRUTA bridge (public-money.md) that procurement and per-school money need.
   First step: give `earthquakes`, `air-quality-stations`, `weather-stations`, `osm-transport-stops` a `uat` property in their builders.

## Not verified / not checked
- Pairing a quarter with a year works (separate `xperiod`/`yperiod`; lag is refused for quarterly, analytics spec); a ratio spec (D6) mixing a school year with a calendar year: not checked.
- INS school year ↔ calendar year convention for `ro-school-population` (2025 = 2025-26?) not checked.
- Why INS counts 559 hospitals vs MS 329 (scope: private units?) and INS vs MS beds: not checked in the source notes.
- Why tourism lau values exist for 1,549 UATs only (missing vs suppressed): not checked.
- All **(cand.)** periods and ids depend on the other notes' "not verified" items (RO-ADAPT `ID`, CUI→SIRUTA match rate,
  GTFS coordinates, CESTRIN licence, census construction-period tables).
- discovery.md was not available when this note was written; its sources (elections, crime, APIA…) are not covered here.
