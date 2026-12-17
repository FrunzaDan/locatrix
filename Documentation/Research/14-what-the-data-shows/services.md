# services (health, education, safety) - research report

Scope: categories health (170 indicators), education (249), safety (32: 21 justice-sensitive, 11 not).
Controls: AGE75 = `ro-population-structure-nuts3/share_aged_75_plus@2025`; GDP = gdp_per_inhabitant; DEN = population density.
Notation: ρ Spearman, p(.) partial Spearman rho, "within k/m" = number of counties (of m with >= 8 places) where the within-county r is positive.

## 1. Nature of the data

### Health
- Mortality (nuts3, 42 places incl. Bucharest RO321; 2000-2025): All-cause and circulatory rates are age-driven: ρ with 75+ share = 0.85 (all), 0.84 (circulatory). All-cause is therefore NOT a health-system signal until age is removed (see F1, F3).
- **Cause coding is a county habit, not epidemiology.** Endocrine per 100k ranges 0.0 (Mehedinți 2024) to 60.8 (Dâmbovița); mental 0.0 in Brașov/Tulcea/Mehedinți/Caraș-Severin vs 17.2 Vrancea. A 40-fold gap between neighbouring counties with similar age is certification practice.
- Infant mortality: only nuts2 rate (8 regions) plus UAT counts. County single-year rates are noise (deaths 5-70 a year).
- Hospital accreditation: `hospitals_accredited_share` counts categories II+III+IV (II = best of the cycle, IV = "reduced confidence"). It is not a quality gauge: Vaslui is 100 % "accredited" with all 5 hospitals in category IV.
- Redundant: beds per 1,000 from `ro-hospital-beds-per-capita` vs `ro-ms-hospital-beds-per-1000` ρ 0.90 (same concept, two sources); family doctors per 10k (CNAS, domicile) vs per 1,000 (UAT staff) ρ 0.84.

### Education
- Exam indicators: attribution is by SCHOOL seat, not pupil residence: small places receive pupils from villages (96 UATs have > 1.2 pupils per school-age child).
- Variance is local, not regional: share of lau variance that is between counties: en_mean 13 %, bac 18 %. Exam outcomes vary far more within a county than between counties.
- **Series break in school units**: definitional breaks in 2004-05 (legal-entity reform) and 2009-10. Only 2012+ is comparable.
- Teachers (nuts3): `teachers_untrained` is 0 in Dolj and Iași vs 8.0 % Ilfov: reporting differences, not real.

### Safety / justice
- Year-to-year ranks are stable (adjacent years ρ 0.72-0.91) but the decade is not: county rank 2015 vs 2024 ρ = 0.40 (theft), 0.30 (assault), -0.09 (homicide). County crime rankings are mostly recording regime, not a persistent county "character".
- Assault and domestic-violence victims reported per 100k are the same-concept pair (ρ 0.80 in 2024): do not read as two findings.
- Fire interventions (IGSU) per 100k: ρ 0.84 with independent satellite fire detections (MODIS). Behaves like a rural-marginality/vegetation-burning gauge, not just fires.

## 2. Findings (best first)

**F1. Distance to the nearest hospital predicts county death rates once age is removed (suppressed relationship). Spice 2, confidence medium-high.**
- osm-health-distance/hospital_distance_km@2026 x deaths_all_causes_per_100k@2025, nuts3, n=42. Raw ρ 0.28 - looks like nothing - but partial(75+ share) 0.58, (75+, GDP, DEN) 0.45.

**F2. Fire-brigade call-outs per 100k predict (negatively) bac pass rate, with age, wealth and density removed. Spice 3 (surprising), confidence medium.**
- fire_interventions_per_100k@2025 x bac_pass_rate@2025, nuts3, n=40: ρ -0.66; partial (75+, GDP, DEN) -0.60. Satellite fire detections (MODIS) ρ -0.44 with bac pass rate.
- Best treated as a probe for a latent "marginality" index. Ask-and-point only.

**F3. Death rates after age: places that deviate. Spice 2, confidence high for the anomaly (Vâlcea), medium otherwise.**
- Vâlcea is among the six oldest counties by 65+ share yet has the lowest age-adjusted rate in 2015-2024, then 12.2 per 1,000 in 2025. Treat as a source anomaly (section 5).

**F4. Counties that do better/worse than their wealth predicts (education). Spice 2, confidence high.**
- Ilfov has the lowest bac pass rate of all 42 counties in 11 of 13 years (2014-2026) vs Bucharest 81.4 %. Hypothesis (untestable here): better pupils commute to Bucharest high schools, leaving a weaker local intake.

**F5. At lau, size (town vs commune) is the biggest correlate of exam grades; emigration and age structure are not. Spice 1, confidence high.**
- en_mean_average@2026 (places with >= 15 candidates, n=1,808): ρ with log population 0.36 (within-county positive in 41/41), employed share 0.38 (41/41).
- Roma share is associated with lower grades (within-county negative in 37/41 counties). Sensitive: do NOT state in site text; keep as ask-and-point ("what else describes places with the lowest grades?"). It cannot separate poverty/housing/school access from ethnicity.

**F6. More schools per 1,000 inhabitants -> lower exam grades (network fragmentation). Spice 1, confidence medium-high.**
- education_units_per_1000@2025-2026 x en_mean_average@2026, lau: ρ -0.34; partial (log pop, log rev) -0.18; negative within 41 of 41 counties. Mechanism: many schools per head = tiny scattered schools.

**F7. School network does not follow pupil decline. Spice 2, confidence high.**
- 2012 -> 2025: national units -4.2 % while pupils fell 13.5 %. Spearman(change in units, change in pupils) at lau = 0.02: no relationship at all.

**F8. External-cause deaths (injury, poisoning) are an economic-vitality gauge, not a road or violence one. Spice 2, confidence medium-high.**
- deaths_external_per_100k@2025 x firms_operating_per_1000@2026, nuts3 n=42: ρ -0.64; partial (median age, GDP) -0.45. vs road injury accidents ρ 0.26, vs assaults ρ 0.00.

**F9. County crime geography: property crime ~ urbanisation and mobility; violence is unrelated. Spice 1, confidence medium.**
- Burglary: ρ -0.64 with born-here share. Theft: -0.59 born-here. Assault: no structural correlate. Homicide: noise.

**F10. Spending per pupil does not show in grades (null, informative). Spice 1, confidence high.**
- education_spend_per_pupil@2025 x en_mean@2026, lau n=1,808: ρ -0.01. Spend per pupil is wealth-driven. Local budgets pay buildings, not teachers.

**F11. Assault and domestic-violence reports are the same dimension; "solved offences" shares the same recording. Spice 2, confidence high (for the by-definition warning).**
- assault_rate x domestic_violence_victims_rate: ρ 0.75-0.84 every year 2016-2024. So: high recorded assault = high recorded family violence = high police activity per head; not "more violence" per se.

**F12. Doctors per 1,000 vs deaths: modest and wealth-confounded. Spice 1, confidence medium.**
- doctors_per_1000@2025 x deaths_all@2025: ρ -0.42, p(75+, GDP) -0.22. Primary care access does not buy lower mortality at county level; specialist concentration weakly does, mostly via wealth.

**F13. Hospital accreditation tells nothing about outcomes and its headline share is misleading. Spice 2, confidence high.**
- accredited share vs all-cause deaths ρ 0.00 (n=42); ρ 0.04 between the headline accredited share and the share in category II.

**F14. Road injuries have no structural cause in this data (strong null). Spice 1, confidence high.**
- road_accidents_injury_per_100k@2025 n=42: all |ρ| <= 0.24 with cars, motorways, density, GDP, age, tourism. Persistence ρ 0.53-0.54: reflects reporting or road/behaviour factors not in the data (traffic volume per km is missing).

**F15. Infant mortality: wealth-weak, and Vaslui/Iași are near Bucharest-level. Spice 2, confidence low-medium.**
- Pooled 2015-2025: IMR vs GDP ρ -0.24. Likely partial under-registration or births at county maternity units: ask-and-point only.

## 3. Proposed site examples
Never proposed: Roma share x grades (identity; owner rule ask-and-point; only a "what else" framing).

## 4. What a general "what does the data show" mechanism needs (with concrete cases)
1. **Age adjustment is mandatory for any death rate.** Raw ρ(hospital distance, deaths) = 0.28 -> 0.58 after 75+ share (suppressor). Warn when the y indicator is flagged as age-driven.
2. **Controls panel: partial ρ with size, wealth, age (default three), with the change from raw to partial shown as an arrow.** Cases: hospital distance 0.28 -> 0.58 (strengthens); doctors per 1,000 -0.42 -> -0.22 (halves); bac vs fire call-outs -0.66 -> -0.60 (survives).
3. **Within-parent consistency (n of m counties agreeing).** en_mean vs size: 41/41. Without this a lau pooled coefficient mixes between-county differences.
4. **Variance decomposition (between vs within parent).** Exams: only 13-18 % between counties; show "most of the story is inside counties".
5. **Stability across periods and an adjacent-year versus decade test.** Crime rank adjacent ρ 0.91 vs decade 0.30: warns it's recording regime. Endocrine county rank ρ 0.97 over years = coding habit.
6. **Same-concept detector.** Beds per 1,000 two sources ρ 0.90; assault vs domestic-violence reports ρ 0.80; pass rate vs pass of enrolled ρ 0.99; shared numerator/denominator (per 100k of the same count). Suppress or label.
7. **Small-number guard and pooling.** County IMR single-year deaths 5-70: pool 2015-2025. Allow "pool last k years" and a minimum-denominator slider.
8. **Change over time as a first-class derived series**: units vs pupils 2012-2025 gives ρ 0.02 at lau, which no level-vs-level view shows. Also needs series-break detection (school units 2004-05 and 2009-10; Iași 2025 causes).
9. **Residual / "better or worse than expected" view**: rank places by residual from the controls; the right place for outlier flags.
10. **Outlier-robustness: Pearson vs Spearman gap and drop-one/drop-Bucharest.** theft vs density r 0.82 but ρ 0.11 (Bucharest); tourism x robbery r 0.64 vs ρ 0.37. Auto-print "driven by <place>" when the top-1 leverage place moves |ρ| by > 0.15.
11. **Seat vs residence flags**: exams by school seat; doctors by workplace; firms by seat; deaths by residence. Show a one-line "counted where" tag per indicator.
12. **Multiple-testing note**: with 393 county rate candidates per focus indicator, chance alone gives some |ρ| ≥ 0.4; replicate across years before believing.
13. **Null results are findings**: spending per pupil x grades (ρ -0.01), road injuries x everything (|ρ| ≤ 0.24), emigration x grades (0.08). A "tested and found nothing" badge prevents repeated suspicion.
14. **Justice guard**: forbid civic/identity pairs; show justice indicators only against non-sensitive context (done via lx.forbidden), plus a "recorded not occurred" caveat banner for justice.
15. **Residual-structure caution**: place partial ρ with a note when the indicator covers a structurally different place type (Bucharest is county and municipality).

## 5. Data problems to report
- **Iași 2025 cause-of-death shift**: neoplasms 241.6 (2024) -> 35.2 (2025) per 100k; other_causes 33.9 -> 150.8. Country trend flat. Source recoding or error for Iași.
- **Vâlcea (RO415) deaths per 1,000**: 8.6 (2024) -> 12.2 (2025), 2015-2024 mean 4.4 per 1,000 below age prediction (next county -2.1). All causes per 100k 969 (2024) -> 1,370 (2025). Probable under-recording / misallocation in previous years.
- **Dolj teachers 2025-2026**: 4,296 vs 6,166 (2024-2025), so pupils per teacher jumps 14.3 -> 21.0 (national max; next 17.4). Likely incomplete submission. Untrained teachers: 0 in Dolj and Iași (not credible).
- **School units series break**: 29,129 (1992) -> 11,865 (2005) -> 7,588 (2010); never compare before 2010.
- **Cause coding variance**: endocrine 0.0 Mehedinți (2024) vs 60.8 Dâmbovița; mental 0.0 (4 counties) vs 17.2 Vrancea. Sum of causes vs all-cause differs up to 9.3 per 100k (Suceava 2024).
- **Hospital accreditation share** misleads (counts category IV as accredited; Vaslui 100 % with all five hospitals in category IV).
- **Hospital counts per UAT**: seat-of-employer attribution (Ceru-Băcăinți 9.1 family doctors per 1,000).
- **IMR**: nuts3 per-1,000 single year is unreliable (counts 5-70).
- **Offence counts**: homicide counts 0-12 per county-year; never rank.
