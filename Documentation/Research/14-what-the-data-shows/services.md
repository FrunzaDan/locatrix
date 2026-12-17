# services (health, education, safety) - research report

Scope: categories health (170 indicators), education (249), safety (32: 21 justice-sensitive, 11 not). All numbers below come from
my own computation on the scratch extract (latest periods unless stated). Scripts: `.../research/services/*.py`.
Proposed site examples (JSON, ready to merge): `/private/tmp/claude-501/s/948579416433/scratchpad/research/services/proposed_examples.json` (14 entries, same
format as correlations.json; n and periods verified; every pair passed `lx.forbidden`).
Controls: AGE75 = `ro-population-structure-nuts3/share_aged_75_plus@2025`; GDP = gdp_per_inhabitant; DEN = population density.
Notation: ρ Spearman, p(.) partial Spearman rho, "within k/m" = number of counties (of m with >= 8 places) where the within-county r is positive.

## 1. Nature of the data

### Health
- Mortality (nuts3, 42 places incl. Bucharest RO321; 2000-2025): deaths by cause per 100k. Median all-cause 1,285; range 711 (Ilfov) - 1,782 (Teleorman). All-cause and circulatory rates are age-driven: ρ with 75+ share = 0.85 (all), 0.84 (circulatory); with median age 0.87. Neoplasms ρ 0.32, external 0.26, others near 0. All-cause is therefore NOT a health-system signal until age is removed (see F1, F3).
- **Cause coding is a county habit, not epidemiology.** Year-to-year county rank stability: all-cause ρ 0.93-0.99, endocrine 0.92-0.97, nervous 0.91-0.94, but other_causes only 0.58-0.60 and mental 0.48-0.77. Endocrine per 100k ranges 0.0 (Mehedinți 2024) to 60.8 (Dâmbovița), 57 Călărași, 55 Argeș, 71 Călărași in 2025; mental 0.0 in Brașov/Tulcea/Mehedinți/Caraș-Severin vs 17.2 Vrancea and 15.4 Călărași. A 40-fold gap between neighbouring counties with similar age is certification practice. Substitution shows up: circulatory x digestive ρ 0.60 across counties, circulatory x external 0.44.
- Infant mortality: only nuts2 rate (8 regions) plus UAT counts. County single-year rates are noise (deaths 5-70 a year). Pooled 2015-2025 (my computation: sum infant deaths / sum births, 12,475 deaths / 2,134,927 births = 5.84 per 1,000 nationally): range 3.1 (București) - 10.1 (Tulcea); half-vs-half decade county ρ = 0.69 (stable enough to read).
- Doctors/units: `doctors_per_1000` (UAT by place of work) range 1.2 (Vaslui) - 9.3 (București), top 5 UATs hold 47 % of all doctors; 396 UATs (3.3 % of population) have none registered; family doctors: 420 UATs (770,567 people, 3.6 %) have none; dentists: 1,483 UATs (17.5 % of population); pharmacies 1,149 UATs (11.8 %); hospitals: 2,917 of 3,175 UATs (48 % of population in UATs with no hospital). Seat-of-employer effect: Ceru-Băcăinți (Alba) shows 9.1 family doctors per 1,000 (registered at a clinic seat); its neighbours show 0.
- Hospital accreditation: `hospitals_accredited_share` counts categories II+III+IV (II = best of the cycle, IV = "reduced confidence"). Median 94.6 %; 25 % of counties at 100 %. It is not a quality gauge: Vaslui is 100 % "accredited" with all 5 hospitals in category IV; its share of category II is 0. ρ(accredited share, share-in-category-II) = 0.04 (n=33).
- Distance to hospital/pharmacy (OSM, 2026, straight line): county mean 1.0 (București) - 14.3 km (Tulcea), median 7.3. Strongly skewed in UATs (a few communes > 25 km).
- Redundant: beds per 1,000 from `ro-hospital-beds-per-capita` vs `ro-ms-hospital-beds-per-1000` ρ 0.90 (same concept, two sources); family doctors per 10k (CNAS, domicile) vs per 1,000 (UAT staff) ρ 0.84; beds per 1,000 domicile/resident versions ρ ~1.

### Education
- Exam indicators: baccalaureate (`bac_pass_rate`, pass among present; 2014-2026; nuts3 42, lau 428 places, 2026), national evaluation (`en_mean_average`, share >= 5; lau 2,444 with 2,444 places but many with < 15 candidates -> noisy). Attribution is by SCHOOL seat, not pupil residence: small places receive pupils from villages (96 UATs have > 1.2 pupils per school-age child; 2,102 UATs < 0.5).
- National bac pass rate (of those present) moved 60.6 % (2014) -> 68.1 (2016) -> 64.5 (2020) -> 75.2 (2022) -> 78.2 (2024) -> 76.9 (2026). Present/enrolled 90-97 %. Pass rate (present) vs pass of enrolled ρ 0.99 (redundant); absentee share ρ -0.72 with pass rate.
- County bac pass rate is stable (ρ 2024 vs 2026 0.88, 2016 vs 2026 0.82).
- Variance is local, not regional: share of lau variance that is between counties: en_mean 13 %, bac 18 %, own revenue 17 %, share 65+ 30 %. Exam outcomes vary far more within a county than between counties.
- **Series break in school units**: `units_total` (lau/nuts3) = 29,129 (1992), 24,481 (2000), 11,865 (2005), 8,244 (2009), 7,588 (2010), 7,069 (2012), 6,773 (2025): definitional breaks in 2004-05 (legal-entity reform) and 2009-10. Only 2012+ is comparable. Pupils: 3.68 M (1992) -> 2.39 M (2025).
- nuts2 only (n=8): early leavers, attainment (Eurostat LFS, small sample noise).
- Teachers (nuts3, 3 school years): `teachers_untrained` is 0 in Dolj and Iași, 0.1 % Argeș/Brăila vs 8.0 % Ilfov: reporting differences, not real. See section 5 for the Dolj 2025-2026 teachers drop.
- Spending per pupil (local budget) is almost wealth-driven at lau (ρ 0.22 with own revenue) and unrelated to grades (F10).

### Safety / justice
- Recorded crime per 100k: theft median 163 (Satu Mare 52 - București 751, Timiș 543); assault median 456 (Satu Mare 199 - Vaslui 886, Hunedoara 801); robbery median 9.0 (Dâmbovița 2.7 - Constanța 61); homicide median 0.5 (0 - Sibiu 2.8; counts of 0-12 a year: noise). Mean theft rate fell from 390 (2016) to 218 (2024).
- Year-to-year ranks are stable (adjacent years ρ 0.72-0.91 for theft, assault, robbery, burglary) but the decade is not: county rank 2015 vs 2024 ρ = 0.40 (theft), 0.30 (assault), 0.40 (robbery), -0.09 (homicide), 0.02 (vehicle theft), 0.29 (people convicted 2015 vs 2025). County crime rankings are mostly recording regime and ageing of cohorts, not a persistent county "character".
- Assault and domestic-violence victims reported per 100k are the same-concept pair (ρ 0.80 in 2024, 0.75 in 2016, partial wealth 0.80): do not read as two findings.
- Road injury accidents per 100k: 47 (Bihor) - 229 (Bistrița-Năsăud); 5-fold. Persistence ρ 0.53 over 2015-2025 but NO structural correlate (F14).
- Fire interventions (IGSU) per 100k: 92 (Satu Mare) - 484 (Mehedinți); ρ 0.80 2018-2025, ρ 0.84 with independent satellite fire detections (MODIS). Behaves like a rural-marginality/vegetation-burning gauge, not just fires.

## 2. Findings (best first)

**F1. Distance to the nearest hospital predicts county death rates once age is removed (suppressed relationship). Spice 2, confidence medium-high.**
- Keys: osm-health-distance/hospital_distance_km@2026 x deaths_all_causes_per_100k@2025, nuts3, n=42. Raw ρ 0.28 (r 0.25) - looks like nothing - but partial(75+ share) 0.58, (75+, GDP) 0.50, (75+, GDP, DEN) 0.45, (median age) 0.38, (65+, median) 0.47. Circulatory: raw 0.21 -> 0.42 / 0.31. Beyond-20 km share: 0.27 -> 0.58 / 0.52.
- Why: remote counties are younger on average, which hides their excess. Dropping Bucharest and Ilfov (n=40): raw 0.29, partial(75+) 0.58, (75+,GDP) 0.52: unchanged. Stable across years: 2012 0.62, 2015 0.59, 2018 0.57, 2021 0.54, 2023 0.48, 2025 0.58 (partial 75+). At lau, the age-adjusted residual of pooled 2015-2025 deaths per 1,000 correlates with hospital distance ρ 0.36 (n=2,744 UATs >= 1,500 inhabitants), positive within 40 of 41 counties; with pharmacy distance ρ 0.33 (40/41).
- Not true by definition. Caveat: straight-line distance; remote = poorer, older-within-age-band, fewer ambulances; ecological. Existing example `far-from-hospital-deaths` is lau and does not remove age at county level.

**F2. Fire-brigade call-outs per 100k predict (negatively) bac pass rate, with age, wealth and density removed. Spice 3 (surprising), confidence medium.**
- fire_interventions_per_100k@2025 x bac_pass_rate@2025, nuts3, n=40 (two counties missing): r -0.72, ρ -0.66; partial (wealth) -0.71, (density) -0.53, (75+, GDP, DEN) -0.60. Within-region (nuts2-demeaned): r -0.72, ρ -0.66: not a regional artefact. En mean: ρ -0.39 (partial wealth -0.49, density -0.19).
- Independent source check: satellite fire detections (MODIS per 100 km2) ρ 0.78 with call-outs, and ρ -0.44 with bac pass rate (n=42); with MODIS as control the call-outs-bac partial is -0.46.
- Time: bac~fire ρ 2018 -0.34, 2021 -0.48, 2024 -0.52, 2025 -0.62 (n=40): strengthening. Call-out rank stable (2018 vs 2025 ρ 0.80). Not explained by Roma share (ρ -0.08 with fire) or emergency interventions (ρ 0.23).
- Interpretation (untested): both measure a south-west/lower-Danube rural-marginality cluster (Mehedinți 484/63 % bac, Teleorman 431, Caraș-Severin 425, Călărași 401). Fire call-outs are also correlated with age (ρ 0.55 with 75+, 0.69 with median age) but bac is not (ρ -0.27).
- Best treated as a probe for a latent "marginality" index. Ask-and-point only.

**F3. Death rates after age: places that deviate. Spice 2, confidence high for the anomaly (Vâlcea), medium otherwise.**
- County death rate per 1,000 (2015-2024 mean) on 65+ share (census): r 0.68; residual lowest: Vâlcea -4.4 per 1,000 (next -2.1 Brașov), highest Giurgiu +3.1, Călărași +2.2. Vâlcea's series: 10.2, 9.7, 9.5, 8.8, 9.0, 10.7, 11.4, 9.2, 7.8, 8.6, then 12.2 (2025), while Argeș, Gorj, Olt, Sibiu are flat 2024-2025 (11.7/11.8, 11.5/11.0, 13.9/13.2, 9.2/9.5). Vâlcea is among the six oldest counties by 65+ share (22.3 %) yet has the lowest rate. Lau pooled residual: the eight lowest UATs (>= 3,000 inhabitants) are all in Vâlcea (-13 to -16 per 1,000). Either deaths of Vâlcea residents were recorded elsewhere in 2015-2024 or the 2025 value is a correction. Treat as a source anomaly (section 5).
- 2025 cause-adjusted deviation (all-cause per 100k on 75+, 65+): above prediction Călărași +127, Botoșani +124, Vaslui +110, Satu Mare +109, Ialomița +97; below Vâlcea -214, Brașov -183, Cluj -130, Alba -89, Bistrița-Năsăud -86. Circulatory: Mehedinți +137, Dolj +122, Giurgiu +110, Tulcea +99; below Timiș -134, Vâlcea -134, Harghita -96, Sibiu -95, Brașov -86.

**F4. Counties that do better/worse than their wealth predicts (education). Spice 2, confidence high.**
- Residuals of bac pass rate on log GDP + log density (R2 only 0.12): Ilfov -17.9 points, Mehedinți -11.6, Călărași -8.7, Teleorman -6.7; above: Cluj +8.7, Brăila +7.5, Alba +7.5, Bacău +7.2.
- Ilfov has the lowest bac pass rate of all 42 counties in 11 of 13 years (2014-2026; rank 2 in 2015 and 2025): 40.7 % (2019) -> 58.5 % (2026) vs Bucharest 81.4 %. Its national-evaluation mean is mid-table (rank 27 from bottom in 2026). Its richest suburban communes are the worst in the country on the evaluation: Ștefăneștii de Jos 4.06 (n=48), Jilava 4.66 (n=50), Mogoșoaia 5.22 (43), Cernica 5.29 (69). Hypothesis (untestable here): better pupils commute to Bucharest high schools, leaving a weaker local intake.
- National evaluation: R2(logGDP+log density) = 0.62 at county level, so counties differ in evaluation largely along wealth; bac is almost independent of wealth (R2 0.12).
- Lau: over-performing communes vs population, revenue, employment and hospital distance (n=770, >= 30 candidates): Brodina (Suceava) 7.02, Straja (Suceava) 7.29, Șanț (BN) 7.29, Moieciu (Brașov) 7.42, Cajvana 7.42, Gura Humorului 7.79; under: Budila (Brașov) 3.07, Ștefăneștii de Jos 4.06, Lungani (Iași) 3.17, Band (Mureș) 3.57, Tărlungeni (Brașov) 4.21. County average residual: Suceava +0.42 (n=61), Prahova +0.38, Harghita +0.36; under: Călărași -0.56 (15), Arad -0.41, Dâmbovița -0.36, Timiș -0.34, Ilfov -0.28.

**F5. At lau, size (town vs commune) is the biggest correlate of exam grades; emigration and age structure are not. Spice 1, confidence high.**
- en_mean_average@2026 (places with >= 15 candidates, n=1,808): ρ with log population 0.36 (within-county positive in 41/41), employed share 0.38 (41/41), own revenue 0.24 (38/41), hospital distance -0.35 (4/41 positive). Mean grade by place size: < 1,500 5.35; 1.5-3k 5.58; 3-5k 5.63; 5-10k 5.93; 10-30k 6.41; > 30k 7.14.
- Partial (log pop, log rev, employed) of hospital distance: -0.16; of log pop (rev, employed, distance): +0.20; employed (pop, rev, dist): +0.20. Stable by year: 2018, 2022, 2024: ρ(log pop) 0.36, 0.36, 0.35; ρ(distance) -0.29, -0.34, -0.34.
- Does NOT matter: share 65+ (ρ 0.08), emigrants per 1,000 (ρ 0.08, p(pop) -0.03), net migration (0.01), natural change (-0.03). The "emigration hurts schools" story does not appear in exam grades.
- Variance explained: R2 (log pop + log rev) = 0.21; adding Roma share 0.31 (Roma share alone R2 0.11). Mean grade by Roma share band (census 2021, identity indicator): < 1 % 5.95 (n=1,002), 1-5 % 6.02, 5-10 % 5.69, 10-20 % 5.41, > 20 % 4.83 (n=96); partial of Roma share given pop, revenue, employment, distance -0.26; within-county negative in 37/41 counties. Sensitive: do NOT state in site text; keep as ask-and-point ("what else describes places with the lowest grades?"). It cannot separate poverty/housing/school access from ethnicity.

**F6. More schools per 1,000 inhabitants -> lower exam grades (network fragmentation). Spice 1, confidence medium-high.**
- education_units_per_1000@2025-2026 x en_mean_average@2026, lau n=2,444 (n=1,808 for >= 15 candidates): r -0.31, ρ -0.34; partial (log pop, log rev) -0.18; negative within 41 of 41 counties; 2018/2022/2024 ρ -0.31/-0.30/-0.31. Mechanism: many schools per head = tiny scattered schools. County level n=42: ρ -0.19 with bac (null) and -0.51 with pupils per teacher (see below).
- Pupils per child 5-19 (school hub) vs grade: r 0.28, ρ 0.18 (p(pop, rev) 0.13).

**F7. School network does not follow pupil decline. Spice 2, confidence high.**
- 2012 -> 2025 (units_total and pupils_preuniversity, comparable period only): national units 7,069 -> 6,773 (-4.2 %) while pupils fell 13.5 % (mean county). At lau (n=3,147 with >= 30 pupils in 2012): 1,398 UATs lost > 30 % of pupils; only 122 of them lost any unit, 1,276 kept or gained. 110 UATs grew > 20 %, 11 of them lost a unit. Spearman(change in units, change in pupils) at lau = 0.02: no relationship at all. County: r 0.61 but ρ 0.30 (driven by Ilfov +80 % units / +34 % pupils).
- Most "closed vs pupil loss": Brașov (-18 units, +14 % pupils), Timiș, Constanța, Sibiu; most kept: Ilfov, Hunedoara -> units +4 % with pupils -26 %, Gorj (-2 %, -31 %), Botoșani (0 %, -24 %), Iași (+7 %, -14 %).
- Needs "change over time" in the mechanism; units total pre-2010 must be blocked (series break). Existing example school-units-follow-pupils (units per 1,000 vs pupils) is about level, not change.

**F8. External-cause deaths (injury, poisoning) are an economic-vitality gauge, not a road or violence one. Spice 2, confidence medium-high.**
- deaths_external_per_100k@2025 x firms_operating_per_1000@2026, nuts3 n=42: r -0.70, ρ -0.64; partial (median age, GDP) -0.45, (GDP) -0.47. Marriages per 1,000 ρ -0.66 (p wealth -0.58), passenger cars per 1,000 -0.61, registrations -0.64, male registered unemployment +0.54. Rank persistence: ρ with firms 2018 -0.65, 2020 -0.65, 2022 -0.64, 2024 -0.55, 2025 -0.64; 5-year average -0.65 (partial -0.41).
- Test of the obvious: external deaths vs road injury accidents per 100k ρ 0.26, vs assaults ρ 0.00, vs homicide 0.09, vs age (median) ρ 0.20. High: Harghita 59, Galați 57, Călărași 55, Neamț 54, Botoșani 54; low: Ilfov 20, București 27, Bihor 28, Cluj 29. Digestive deaths co-move (ρ 0.49, p wealth 0.34): possible alcohol-related cluster (alcohol not measured here).
- Firms are counted at registered seat (Bucharest/Ilfov inflated); drop-test: not applicable beyond the two (ρ with cars, not seat-based, -0.61).

**F9. County crime geography: property crime ~ urbanisation and mobility; violence is unrelated. Spice 1, confidence medium.**
- Averages 2020-2024 (nuts3, n=42). Burglary: ρ -0.64 with born-here share (2021 census; p(DEN) -0.62, p(GDP) -0.57), +0.55 with share living in >= 1,500/km2 grid cells (p 0.46-0.60). Theft: -0.59 born-here, +0.49 dense cells, +0.39 GDP. Robbery: +0.52 dense cells, +0.41 tourism nights per 1,000 (p wealth 0.22; r 0.64 vs ρ 0.37: outliers Constanța/Brașov). Assault: no structural correlate (|ρ| < 0.3 with density, wealth, bars, tourism, youth, unemployment). Homicide: noise.
- Hypotheses that failed: bars per 1,000 (SITUR) vs theft ρ 0.09, vs assault -0.30, vs robbery 0.26 (p 0.30); youth share 15-29 ρ -0.15 (theft), +0.23 (homicide); tourism vs theft 0.17; unemployment vs theft -0.17 (wrong sign); vs convictions see below.
- Theft vs assault ρ 0.17-0.34 across years: two separate geographies.
- Robustness: theft vs density r 0.82 but ρ 0.11 (Bucharest outlier, not re-run without it); use Spearman.

**F10. Spending per pupil does not show in grades (null, informative). Spice 1, confidence high.**
- education_spend_per_pupil@2025 x en_mean@2026, lau n=1,808: r -0.02, ρ -0.01; p(pop, revenue) -0.01/-0.06. County: ρ 0.20 with bac (p wealth 0.03). Spend per pupil is wealth-driven (ρ 0.22 with own revenue) and largest in Bucharest (8,190 lei) and Cluj (8,032) vs Prahova 2,941. Local budgets pay buildings, not teachers.

**F11. Assault and domestic-violence reports are the same dimension; "solved offences" shares the same recording. Spice 2, confidence high (for the by-definition warning).**
- assault_rate x domestic_violence_victims_rate: ρ 0.75-0.84 every year 2016-2024 (n=42), p(GDP) 0.75-0.84. Assault ~ offences_solved_police_rate ρ 0.68. So: high recorded assault = high recorded family violence = high police activity per head; not "more violence" per se. Satu Mare lowest (199 assaults), Vaslui highest (886); R2 with wealth + density just 0.06.
- Domestic violence (rate) also: -0.58 with dental practices per 100k (p -0.59), -0.45 with floor area per dwelling.

**F12. Doctors per 1,000 vs deaths: modest and wealth-confounded. Spice 1, confidence medium.**
- doctors_per_1000@2025 x deaths_all@2025: ρ -0.42, p(75+) -0.40, p(75+, GDP) -0.22, drop Bucharest+Ilfov n=40: ρ -0.38, p(75+) -0.39, (75+, GDP) -0.24. Outpatient specialists per 10k: ρ -0.48, p(75+, GDP) -0.27. Family doctors per 10k: ρ -0.01 (positive after wealth +0.32). Beds per 1,000: ρ -0.20 (p 75+ -0.35, p wealth 0.07). Health spend per head: ρ -0.04. Primary care access does not buy lower mortality at county level; specialist concentration weakly does, mostly via wealth.
- Respiratory deaths vs family doctors per 10k: ρ 0.46 2025 but 0.17-0.24 in 2016-2021: unstable, not reported as a finding (diagnosis detection by availability possible).

**F13. Hospital accreditation tells nothing about outcomes and its headline share is misleading. Spice 2, confidence high.**
- accredited share vs all-cause deaths ρ 0.00 (p 75+ 0.20, n=42); share of hospitals in category II (n=33 counties with >= 5 categorised hospitals): ρ -0.33 with deaths (p 75+ -0.04, ~0), +0.40 with doctors per 1,000, ρ 0.04 with the headline accredited share. Counties: category II share 0 % Vaslui (5/5 in IV), 8 % Hunedoara, 20 % Bistrița-Năsăud and Mehedinți, vs 88 % Bihor and Suceava, 84 % Dolj. Categories: 354 II, 131 III, 59 IV, 29 V, 20 VI of 593 nationally.

**F14. Road injuries have no structural cause in this data (strong null). Spice 1, confidence high.**
- road_accidents_injury_per_100k@2025 n=42: vs cars per 1,000 ρ -0.12 (p GDP -0.21), motorway km per 1,000 km2 ρ -0.16, fuel stations -0.24, density 0.00, GDP -0.01, median age -0.19, tourism 0.18, bac 0.00, 5-year pooled all |ρ| <= 0.11 (cars -0.11, density -0.01, tourism 0.05). Highest: Bistrița-Năsăud 229, Mehedinți 221, Iași 187, Mureș 183, București 177; lowest Bihor 47, Alba 79, Satu Mare 99. R2(wealth + log density) 0.01. Persistence ρ 0.53-0.54 (2015/2019 vs 2025): reflects reporting or road/behaviour factors not in the data (traffic volume per km is missing).

**F15. Infant mortality: wealth-weak, and Vaslui/Iași are near Bucharest-level. Spice 2, confidence low-medium.**
- Pooled 2015-2025 (my computation): IMR vs GDP ρ -0.24 (r -0.43), density ρ -0.42, hospital distance ρ 0.38 (p wealth 0.32; p density 0.26), perinatal deaths per 100k ρ 0.45, doctors per 1,000 ρ -0.18, hospitals accredited n/a, Roma share ρ 0.04, unemployment 0.24, family doctors ρ -0.17. Residual after log GDP + log density (R2 0.36): lower than predicted: Vaslui -1.6, Teleorman -1.6, Dâmbovița -1.3, Timiș -1.2; higher: Tulcea +2.8, Mureș +1.8, Botoșani +1.6, Călărași +1.5. Vaslui 4.6/1,000 (239 deaths / 51,907 births 2015-2025; deaths fell 40 -> 15 a year) and Iași 4.5 vs neighbours Botoșani 7.8, Suceava 7.4 and Mureș 8.1. nuts2 (n=8, 2024): București-Ilfov 3.5, Nord-Est 8.3, Centru 8.1 and total fertility ρ 0.88 (r 0.92). Likely partial under-registration or births at county maternity units: ask-and-point only.
- Single-year county IMR vs hospital distance ρ 0.16: too noisy; do not publish single-year rates.

**F16. Early school leaving: Nord-Est improved the most; Sud-Est is stuck. Spice 2, confidence medium (survey n=8).**
- early_leavers nuts2: Nord-Est 25.3 % (2015) -> 12.8 % (2025); Sud-Est 24.9 -> 25.1; Centru 24.2 -> 18.3; Sud-Vest Oltenia 16.2 -> 18.0; Vest 8.5 -> 8.7; București-Ilfov 6.6 -> 7.9. The poorest region (Nord-Est) now has a lower early-leaving rate than Sud-Muntenia, Centru, Sud-Est and Oltenia. n=8 only, LFS sample noise; reading needs change over time.

**F17. Hospital maldistribution and "deserts". Spice 1, confidence medium.** 420 UATs with 3.6 % of the population (770k) have no family doctor at all; their mean hospital distance 13.2 km vs 11.3 km for all UATs (small gap). 1,483 UATs have no dentist (17.5 % of population). Doctors and dentists concentrate: top 5 UATs hold 47 % of doctors, 39 % of dentists.

**F18. Tourism and robbery: outlier-driven. Spice 0-1, confidence medium.** nights per 1,000 x robbery rate (2024): r 0.64 but ρ 0.37 (n=42), p(GDP) 0.22; burglary r 0.33 ρ 0.22; theft ρ 0.17; assault ρ -0.03.

**F19. Convictions are an unstable measure. Spice 1, confidence medium.** persons_convicted_rate 2015 vs 2025 ρ 0.29 (n=42), residual R2 with wealth + density 0.11; highest residuals Arad +96, Bacău +82, Mehedinți +78, Maramureș +75; lowest Prahova -116, Mureș -94, Harghita -87, Ialomița -84. Convictions ρ 0.41 with perinatal deaths per 100k (an unlikely pair; chance). Existing examples already pair convictions with unemployment (ρ weak).

## 3. Proposed site examples
See `proposed_examples.json` (14). Summary (id: pair, level, n verified at the periods):
1. far-from-hospital-deaths-age-counties: hospital_distance_km@2026 x deaths_all_causes_per_100k@2025, z share_aged_75_plus@2025; nuts3 n=42.
2. fires-and-baccalaureate-counties: fire_interventions_per_100k@2025 x bac_pass_rate@2025, z fire_detections_modis_per_100km2@2025; nuts3 n=40.
3. injury-deaths-and-firms: firms_operating_per_1000@2026 x deaths_external_per_100k@2025; nuts3 n=42.
4. burglary-and-born-here: born_here_share@2021 x offences_burglary_rate@2024; nuts3 n=42 (justice x non-sensitive: allowed).
5. assault-and-domestic-violence-reports: domestic_violence_victims_rate@2024 x offences_assault_rate@2024; both justice; n=42.
6. two-crime-maps-theft-assault: theft x assault @2024, z residents_in_cells_1500_share@2021; n=42.
7. road-injuries-and-motorways: motorway_expressway_km_per_1000km2@2026 x road_accidents_injury_per_100k@2025; n=42 (null).
8. exam-grades-and-jobs: employed_share@2021 x en_mean_average@2026; lau n=2,444.
9. exam-grades-hospital-distance-density: hospital_distance_km@2026 x en_mean@2026, z population_density@2025; lau n=2,444.
10. exam-grades-and-spending-per-pupil: education_spend_per_pupil@2025 x en_mean@2026; lau (n≈2,444).
11. exam-grades-and-school-hubs: pupils_per_school_age_child@2025 x en_mean@2026; lau n=2,444.
12. accredited-hospitals-and-deaths-age: hospitals_accredited_share@2025 x deaths_all@2025, z 75+ share; n=42.
13. endocrine-deaths-same-counties-every-year: deaths_endocrine_per_100k@2023 x @2025 (same indicator, two periods; check tool supports it); n=42.
14. tourism-and-robbery: tourist_nights_per_1000@2025 x offences_robbery_rate@2024; n=42.
Not proposed but strong: education_units_per_1000 x en_mean (lau, F6; overlaps existing units/pupils view); firms vs externally caused deaths is #3.
Never proposed: Roma share x grades (identity; owner rule ask-and-point; only a "what else" framing).

## 4. What a general "what does the data show" mechanism needs (with concrete cases)
1. **Age adjustment is mandatory for any death rate.** Raw ρ(hospital distance, deaths) = 0.28 -> 0.58 after 75+ share (suppressor). Raw ρ(all-cause, GDP) -0.40 -> -0.34 partial. Show an "age-standardised" or "residual after age" toggle, and warn when the y indicator is flagged as age-driven.
2. **Controls panel: partial ρ with size, wealth, age (default three), with the change from raw to partial shown as an arrow.** Cases: hospital distance 0.28 -> 0.58 (strengthens); doctors per 1,000 -0.42 -> -0.22 (halves); bac vs fire call-outs -0.66 -> -0.60 (survives).
3. **Within-parent consistency (n of m counties agreeing).** en_mean vs size: 41/41; vs hospital distance 37/41 negative; vs Roma share 37/41 negative; vs education units per 1,000 41/41 negative. Without this a lau pooled coefficient mixes between-county differences.
4. **Variance decomposition (between vs within parent).** Exams: only 13-18 % between counties; show "most of the story is inside counties" and automatically switch to within-county view.
5. **Stability across periods and an adjacent-year versus decade test.** Crime rank adjacent ρ 0.91 vs decade 0.30: warns it's recording regime. Endocrine county rank ρ 0.97 over years = coding habit. Show the period slider with the coefficient and flag "stable in rank but not in level".
6. **Same-concept detector.** Beds per 1,000 two sources ρ 0.90; assault vs domestic-violence reports ρ 0.80; pass rate vs pass of enrolled ρ 0.99; shared numerator/denominator (per 100k of the same count). Suppress or label.
7. **Small-number guard and pooling.** County IMR single-year deaths 5-70: pool 2015-2025 (half-vs-half ρ 0.69). Lau exam means with < 15 candidates dropped (n 2,444 -> 1,808) changes ρ(size) from 0.36 to 0.36 but removes the extreme tails. Allow "pool last k years" and a minimum-denominator slider; show the Poisson/binomial confidence band.
8. **Change over time as a first-class derived series** (percentage change between two years): units vs pupils 2012-2025 gives ρ 0.02 at lau, which no level-vs-level view shows; nuts2 early leavers 2015 vs 2025. Also needs series-break detection (school units 2004-05 and 2009-10; Iași 2025 causes).
9. **Residual / "better or worse than expected" view**: rank places by residual from the controls. Gives named lists (Vâlcea, Ilfov bac, suburban communes) and is the right place for outlier flags.
10. **Outlier-robustness: Pearson vs Spearman gap and drop-one/drop-Bucharest.** theft vs density r 0.82 but ρ 0.11 (Bucharest); tourism x robbery r 0.64 vs ρ 0.37. Auto-print "driven by <place>" when the top-1 leverage place moves |ρ| by > 0.15.
11. **Seat vs residence flags**: exams by school seat (pupils per child 5-19 above 1 means hub); doctors by workplace (Ceru-Băcăinți 9.1/1,000); firms by seat; deaths by residence. Show a one-line "counted where" tag per indicator.
12. **Multiple-testing note**: with 393 county rate candidates per focus indicator, chance alone gives some |ρ| ≥ 0.4; report the expected maximum |ρ| from a permutation of the same scan (not computed here) next to any scan result; in my scan of 393 county rate indicators several pairs reached |ρ| 0.45-0.6 per focus indicator, so replicate across years before believing.
13. **Null results are findings**: spending per pupil x grades (ρ -0.01), road injuries x everything (|ρ| ≤ 0.24), emigration x grades (0.08), bars x assault. A "tested and found nothing" badge prevents repeated suspicion.
14. **Justice guard**: forbid civic/identity pairs; show justice indicators only against non-sensitive context (done via lx.forbidden), plus a "recorded not occurred" caveat banner for justice.
15. **Residual-structure caution**: place partial ρ with a note when the indicator covers a structurally different place type (Bucharest is county and municipality; Bucharest-Ilfov dominate hospital/doctor counts).

## 5. Data problems to report
- **Iași 2025 cause-of-death shift**: neoplasms 241.6 (2024) -> 35.2 (2025) per 100k; other_causes 33.9 -> 150.8; endocrine 21.1 -> 34.7. Country trend flat (265.9 neoplasms). Source recoding or error for Iași. Gives the lowest neoplasm rate in Romania (35.2) and the highest "other" (150.8).
- **Vâlcea (RO415) deaths per 1,000**: 8.6 (2024) -> 12.2 (2025), 2015-2024 mean 4.4 per 1,000 below age prediction (next county -2.1). All causes per 100k 969 (2024) -> 1,370 (2025). Probable under-recording / misallocation in previous years.
- **Dolj teachers 2025-2026**: 4,296 vs 6,166 (2024-2025), so pupils per teacher jumps 14.3 -> 21.0 (national max; next 17.4). Likely incomplete submission. Untrained teachers: 0 in Dolj and Iași, 0.1 % Argeș, Brăila (not credible), 8.0 % Ilfov.
- **School units series break**: 29,129 (1992) -> 11,865 (2005) -> 7,588 (2010); never compare before 2010.
- **Cause coding variance**: endocrine 0.0 Mehedinți (2024) vs 60.8 Dâmbovița, 71.1 Călărași (2025); mental 0.0 (4 counties) vs 17.2 Vrancea, 15.4 Călărași; nervous 3.1 Mehedinți vs 51.3 Călărași (2025). Sum of causes vs all-cause differs up to 9.3 per 100k (Suceava 2024).
- **Outpatient doctor income Bistrița-Năsăud 2026-Q2**: 22,183 lei vs 57,557 (Q1) and median 105,322; looks like a partial quarter (n=38 of 42 counties for the 7h indicator; 35 for reduced hours).
- **Hospital accreditation share** misleads (counts category IV as accredited; Vaslui 100 % with all five hospitals in category IV).
- **Hospital counts per UAT**: 2,917 UATs show no hospital but several communes show doctors > expected (Ceru-Băcăinți 9.1 family doctors per 1,000, Ocoliș 4.2, Bogda 3.8) - seat-of-employer attribution.
- **Fire interventions**: two counties without values (n=40); Bucharest-Ilfov gap.
- **IMR**: nuts3 per-1,000 single year is unreliable (counts 5-70).
- **Offence counts**: homicide counts 0-12 per county-year (rates 0.0-2.8); never rank.
