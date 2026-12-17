# profile: the nature of all the data (2,156 indicators, nuts3 and lau)

Method: scripts in `research/profile/` (prof.py, scan.js, size.py, infl.py, pca.js, pcpart.py, logt.py, laurr.py, lausum.py, links.py, jumps.py, two.py). Latest period with >= 30 places per indicator (the extract's matrix). Justice x civic/identity pairs never computed (`lx.forbidden`). "Rate" = aggregation `none`, "count" = `sum`.

## 1. Nature of the data

### Catalogue shape
- 2,156 indicators, 254 datasets, 18 categories (economy 360, public-money 322, education 249, housing 211, health 170, labour 163, demographics 148, civic 146, society 85, tourism 66, transport 65, ... heritage 13).
- Levels with >= 30 places (nuts2 >= 8): nuts3 1,861 indicators; lau 1,010 (1,009 numeric + 1 categorical: mayor_continuity); nuts2 only 237 (+451 shared with nuts3). 13 indicators have no usable level (LFS by sex/education nuts2, "distance learning" graduates, medico-social day beds).
- 1,564 (73 %) are counts/totals (`sum`), 592 (27 %) rates. Units: % 329, lei 280, persons 193, buildings 184, graduates 92, million lei 87. Rate denominators are NOT uniform: per inhabitant 43, per 1,000 inhabitants 41, per 100,000 residents 22, per 10,000 inhabitants 12, per 100,000 inhabitants 10, "(domicile)" 7, "per inhabitant at 2005 prices" 5, per 1,000 live births 2, per 100 men 2, per pupil 2. "Residents" (census/Eurostat) vs "inhabitants/domicile" (INS register incl. emigrants) is mixed inside the same unit text.
- Periods: nuts3 561 indicators single-period, 286 with 2-4, 94 with 5-9, 452 with 10-19, 468 with 20+ (first period as early as 1961/1970/1990; 111 start 1990, 218 start 2008). lau: 346 single, 215 2-4, 49 5-9, 179 10-19, 221 20+. Latest lau period: 2025 for 433 indicators, 2026 for 201, 2021 (census) 127, 2024 85, 2005 28, 2019 24, 2014 19, **2071 (climate projection windows) 36**, 1999 8. So "latest" is not one year: the same screen mixes 2014 land use, 2021 census, 2025 and 2026 register data.
- Coverage at lau (n of 3,181 UATs): 758 indicators >= 3,000; 147 in 1,500-3,000; 105 < 1,500. Low-coverage families: infrastructure (median n 1,088; 62 % < 1,500: sewer/water/heat/transit only where a network exists), heritage (38 % < 1,500), health (37 %: hospitals, beds), economy (21 %), transport, education (20 %). At nuts3: 1,573 indicators have all 42 counties, 214 have 41, 17 have 40, 11 have exactly 30. A smaller n is mostly structural (only places that have a hospital/network/town status), not random missingness: a correlation on n < 1,500 is a correlation among towns.

### Distribution shape
- **Heavy tails / log axes**: skew > 3 in 800/1,861 nuts3 indicators and 812/1,009 lau (80 %); skew > 10 in 671 lau (66 %); max/median > 100 in 69 nuts3 and 429 lau (43 %), > 1,000 in 12 nuts3 and 215 lau. Most extreme: mf_caen_d_turnover (lau) max Bucharest 71.1 bn lei vs median 4,889 (ratio 14.5 million); mf_subscribed_capital 168,611x; cadastre_apartments 105,926x (Bucharest 847,409 vs median 8).
- **Zero-inflated** (share of places with exactly 0): lau 383 indicators > 25 % zeros, 314 (31 %) >= 50 %, 188 (19 %) >= 90 %; nuts3 170 > 25 %, 121 >= 50 %, 48 >= 90 %. Zero-heavy lau families: health-units-uat (29 indicators), road-programme-km (24), census mother tongue (16) and ethnicity (15), situr accommodation (12), hospital-beds-uat (10), education-units-uat (9), 1999-2005 budget lines (9), budget revenue titles (9). By category (>= 50 % zeros, counts): society 59, tourism 55, health 52, public-money 48, transport 33.
- Negative values: 23 nuts3 / 52 lau indicators have negatives. Legitimate balances: natural_change (-6,897 persons, 42 of 42 counties negative), net_migration, population_change (31 of 42 negative), recovered_payments (42/42 UATs). Budget lines with negatives are accounting corrections (e.g. county-council `eu_amounts_2014_2020` 12 negative, UAT `other_revenue_2000` 9 negative, mf_equity -5.56 bn lei in one county).
- **Mostly one value**: nuts3 blood_transfusion_centres (98 % identical), saligny_allocated_county_council (90 %), onrc_median_age (67 %).
- Bucharest dominance: Municipiul București has the maximum in **860 of 1,861 nuts3 indicators (RO321, 46 %)** and 543 of 1,009 lau (54 %). Next: Constanța 13, Desa 11 (tiny), Cluj-Napoca 10 at lau; at nuts3 RO322 Ilfov 89, RO213 86, RO223 70.

### Redundancy (same thing measured twice)
- Indicators with a |rho| >= 0.95 partner (non-forbidden): nuts3 980/1,861 (rate-type 169 of 394; count-type 811 of 1,467); lau 429/1,009 (rate 88 of 250; count 341 of 759). Of cross-dataset pairs at >= 0.95 (nuts3): 10,336 count-count (size), 122 rate-rate, 5 mixed; (lau) 923, 52, 21. Rate-rate near-duplicates collapse into a few families:
  - election families: `voters-age-sex-*` (126 indicators = 5.8 % of the catalogue, five elections, same age/sex shares, rho 0.98-0.9985 across elections), `turnout-european` vs `turnout-local` 2024 (rho 0.985 nuts3, 0.992 lau: elections held the same day, so one measurement, not two).
  - `roadapt-*` projections (36 indicators; temperature RCP4.5/8.5 and its percentiles are rho 0.99+ with each other and -0.99 with heating degree days), `climate-uat` hot_days vs roadapt hot_days 0.97-0.98 (observation vs model, same geography).
  - derived twins: count vs its own per-10k/per-100km2 (ev_charging_stations vs per 10,000: rho 0.9989 at lau because both are mostly zeros; clinics 0.9986; fire detections 0.994; infant deaths vs per 1,000 live births 0.991; kindergartens 0.993). These are the same numbers twice, not findings.
  - genuine cross-source pairs (two sources, one concept): see section 3 and the table below.
- Genuine two-source pairs (rate vs rate), r/rho, n:

| pair | level | n | r | rho | median gap and notes |
|---|---|---|---|---|---|
| ins enterprises per 1,000 (2024) vs onrc firms operating per 1,000 (2026) | nuts3 | 42 | 0.972 | 0.929 | ONRC is 2.55x INS (median); Bucharest 63.8 vs 168.9, Ilfov 77.0 vs 166.4, Cluj 59.1 vs 129.9; Mehedinți 17.3 vs 56.6 |
| census share 0-14 (2021) vs Eurostat share 0-14 (2021) | nuts3 | 42 | 0.956 | 0.967 | median -0.22 pt; Ilfov 18.5 vs 16.7 |
| natural change per 1,000 Eurostat (2024) vs INS-by-domicile (2024) | nuts3 | 42 | 0.965 | 0.947 | systematically +1.19; Vaslui -7.0 vs -3.1, Mehedinți -9.2 vs -6.1, Galați -6.8 vs -4.6 (denominator: Eurostat residents vs INS domicile) |
| hospital beds per 1,000 INS (2024) vs Ministry (2024) | nuts3 | 42 | 0.923 | 0.906 | Cluj 9.6 vs 8.2, Vaslui 3.9 vs 5.2, Hunedoara 7.5 vs 8.8 |
| registered unemployed per 1,000 residents vs registered unemployment rate (2025-12) | nuts3 | 42 | 0.959 | 0.954 | 3.9x scale gap: Dolj 33.6 vs 8.6 |
| pensioners share vs share 65+ (both census 2021) | nuts3 / lau | 42 / 3,179 | 0.926 / 0.933 | 0.890 / 0.923 | median -3.1 to -3.7 pt (fewer 65+ than pensioners); Hunedoara 30.1 vs 22.7, Gorj 24.4 vs 18.7; lau Rovinari 13.4 vs 6.8, Ceru-Băcăinți 18.9 vs 35.2 |
| share 65+ census (2021) vs INS domicile (2021) | lau | 3,179 | 0.953 | 0.949 | Șărmășag 41.4 vs 15.5 (census: 53 children 0-14 and 1,975 aged 65+ of 4,772 residents = institutional population effect) |
| living area per resident census vs INS stock (2021) | lau | 3,181 | 0.923 | 0.932 | Brebu Nou 205 vs 115 m2; Berceni 46 vs 70 (suburb: census residents > domicile) |
| dwellings per 1,000 census vs stock (2021) | lau | 3,181 | 0.912 | 0.889 | Brebu Nou 2,795 vs 1,547; Moșna 615 vs 253 |
| apia blocks share (2025) vs arable_land_share (2014) | lau | 3,181 | 0.912 | 0.914 | Sulina 60.3 vs 0.0, Sinaia 20.3 vs 0.0, Mioarele 78.8 vs 0.4 |
| mf_employees_per_1000 vs employees_per_1000 (2024/2025) | lau | 3,181 | 0.772 | 0.733 | seat effect: Mădârjac 0.6 vs 54.3, Boghești 0.8 vs 52.1 |
| expenditure vs transfers per capita (2025) | lau | 3,181 | 0.920 | 0.874 | transfers are 0.60 of spend (median); Ariceștii Rahtivani 17,053 vs 881 |

Already on the site (existing_examples): schools, hospitals, pharmacies (INS/ministry vs OSM), beds INS vs ministry (counts), unemployed registered vs census, population domicile vs census, family doctors, births, employees INS vs mf (both levels). Not on the site yet: the rows for pensioners/65+, census vs domicile 65+, living area, dwellings, apia vs arable, ONRC vs INS enterprises (existing `firm-seats-and-workplaces` pairs local_units with firms_operating, not enterprises), natural change, census vs Eurostat children, registered unemployed.

### Units, denominators and defects found
- `absent_population_share` is negative in 490 UATs (Berceni -61.0, Cârcea -55.2, Crevedia -47.6: census residents > domicile register = commuter suburbs) and at nuts3 Ilfov -16.4 (max Vaslui 26.2); it is the one indicator that is a signed share, not an error.
- Turnout > 100 % (AEP): latest period rows > 100: European 30 (max Bara 167.7), local 25 (167.4), parliamentary 15 (Poroina Mare 163.0), presidential r1 11 (Zimbor 124.1), r2 max 145.7 (Fundata/Zimbor-type places), referendum max 106.5. Min turnout 7.6-12.6 % (Moșna, Scânteia, Grajduri: register inflated by emigrants).
- `sewer_to_water_network_pct`: 301 of 1,757 UATs > 100 %, max Lupac 3,025 %, Dărmănești 1,700 %, Bălăușeri 1,000 %; nuts3 Bucharest 149.5 % (a ratio of two lengths, not a share; dependency_ratio_2/4 up to 103.4 are legitimate ratios).
- Series breaks (nuts3, consecutive periods, >= 30 counties, indicators with >= 4 periods): 19,033 transitions examined; 769 (4.0 %) shift the median county by > 1.5x; 297 transitions (160 indicators, 60 datasets) by >= 2x. Another 1,569 transitions have one county deviating > 5x from the median change. Worst: county-council `other_revenue_2016_2022` 2017->2018 x114 median; `local_budget_pnrr_projects_expenditure` 2023->2024 x47; UAT `eu_amounts_2014_2020` 2016->2017 x16.9; UAT education chapter 2017->2018 x0.22 (a reclassification: wages moved off the local budget); `eu_projects` UAT 2009->2010 x13; `graduates_arts_crafts` 2010->2011 x0.088; `special_purpose_revenue_2000_2003` 2002->2003 x0.087; fire_detections_modis 2022->2023 x0.197 (sensor/processing change); `domicile immigrants` 1994->1995 x4.35; covid year 2019->2020 x0.21-0.46 for spectators, ONRC closures, tourism. Budget datasets dominate (local-budget-* families account for ~100 of the 297).
- Single places that spike: nuts3 county jumps are led by Ilfov-adjacent and small counties (RO322 23, RO225 17, RO414 17, RO317 16); datasets mf-statements(-caen), county-council expenditure, gross/net investment county.

## 2. Findings (about the data itself)

1. **Count indicators are mostly size.** 73 % of indicators are counts. Among cross-dataset pairs at |rho| >= 0.7 (n = 42 counties, no justice mix) 215,012 of 225,617 (95 %) are count-count; controlling population (rank partial) 58.9 % lose more than half their rho and 42.8 % end below |0.3| (14 % flip sign). Mixed count-rate: 18 % collapse. Rate-rate: only 2 % collapse on size, 2.1 % on size+wealth. At lau (rho >= 0.5, n >= 2,500, 40,362 pairs): 90 % count-count; of 18,231 count-count at >= 0.7, a 400-pair random sample: 78 % collapse on population, 58 % below |0.3|, 16 % flip sign. Rate-rate at lau: 1,496 pairs at >= 0.5; sample of 500: 1 % collapse on size+wealth (rate pairs survive size). Spice 2, confidence high. => default: never show a count pair without a per-capita/size-adjusted twin.
2. **Two latent axes explain 41 % of all county rate variation.** PCA of 283 non-duplicate rate indicators (rank-standardised, n = 42; voters-age-sex and roadapt datasets removed, 286 available at >= 95 % coverage): PC1 23.6 % = economic/urban axis (staff per 1,000, employees, enterprises, electric car share; high: Timiș, București, Cluj, Ilfov; low: Teleorman, Vaslui, Mehedinți, Ialomița); PC2 17.5 % = age structure (youth share -0.92, ageing index +0.88; young: Suceava, Vaslui, Botoșani, Iași; old: Prahova, Olt, Vâlcea, Hunedoara); PC3 7.9 % (pupils per teacher, PNRR, arable vs forest; Covasna, Harghita, Sălaj vs Ilfov, Brăila). At lau: PC1 13.3 % = urban density vs ageing (density 0.75, 65+ -0.75, deaths per 1,000 -0.71), PC2 10.8 % = economic activity (firms 0.73, turnout 0.70, own revenue 0.65, employees 0.62; Brașov, Timișoara, Bușteni, Sinaia vs Mironeasa, Oniceni), PC3 6.4 % = land/climate (arable +0.88, tmin +0.84, forest -0.79). Spice 1, confidence high. Consequence: of 849 cross-dataset non-duplicate county rate-rate pairs at |rho| >= 0.7, **528 (62 %) lose more than half their rho and 390 (46 %) fall below |0.3| once PC1 and PC2 are held fixed** (PC1 alone: 104 = 12 %). Survivors (partial >= 0.6): absent_population_share x turnout (below), cnas providers vs family doctors, apia declared share x arable land, beds sources.
3. **Bucharest and Ilfov are the answer to "who is extreme".** Among 391 nuts3 rate indicators, Ilfov is the top in 51 and the bottom in 64; București top in 47, bottom in 38 (together 200 of 391 = 51 % of rate indicators have one of the two at an end of the range); then Teleorman (top 40, bottom 30), Vaslui (bottom 36), Tulcea, Cluj, Iași. Robust-z |z| > 6 extremes: București 27, Ilfov 22, Tulcea 12. At lau the extremes are not the capital but the commuter belt and tiny places: most often |z| > 6 in rate indicators are Brebu Nou 26, Dumbrăvița 23, Giroc 22, Ștefăneștii de Jos 21, București 20, Moșnița Nouă 20, Chiajna 19, Pardoși 19, Râmeț 19, Oraș Voluntari 18 (13,882 extreme cells in 228 rate indicators; 24 % in the smallest population quartile, 34 % in the largest). Spice 2, confidence high.
4. **A single place rarely drives a county rate-rate correlation (Spearman) but often drives Pearson.** For 3,095 cross-dataset rate pairs with rho >= 0.7 (n = 42, |rho| < 0.95), dropping the single most influential county moves |rho| by > 0.08 in only 68 (2.2 %); median max shift 0.033, p90 0.055, max 0.137. But |Pearson r - rho| > 0.15 in 121 pairs (3.9 %); on random pairs of all indicators with non-negative values the gap |r - rho| > 0.2 occurs in 24 % (nuts3, 1,388 of 5,782) and 33 % (lau, 809 of 2,435); log1p brings the gap to <= 0.1 in 53 % and 54 % of those. Median gap 0.101 -> 0.045 (nuts3), 0.104 -> 0.035 (lau). Strong rho >= 0.5 with Pearson < 0.3: 9 % of strong nuts3 pairs (162 of 1,835), 5 % lau (16 of 310). Spice 1, confidence high. => use Spearman (or log axes) as the headline and show Pearson only after a log transform.
5. **The link finder's output already survived the size/wealth/within-county tests; only the unfiltered space shows the problem.** In links_found (300 nuts3, 65 lau) 278/300 nuts3 survive size and wealth (|partial| >= half of rho; 14 wealth collapses), 52/65 lau survive both (6 size collapse < half, 7 below |0.3|, 2 wealth). Within-county agreement at lau: of 60 pairs with counties of >= 15 UATs, minimum agreement 0.68 (hospital_beds_per_1000 x residents_in_cells_1500_share), only 2 < 0.8, none < 0.5: no Simpson reversal among listed pairs. On the full rate-rate lau space (594 pairs, 500 sampled): 10 below 0.8, 2 below 0.6, 0 flip majority. Sign flips within counties are rare in rate-rate pairs; the risk is in count pairs. Spice 0, confidence high.
6. **Series breaks are common and budget-driven.** 4.0 % of 19,033 nuts3 year-to-year steps shift the typical county by > 1.5x; 297 steps >= 2x in 160 indicators; 60 datasets involved; budget families are about one third. A trend chart or a "change over time" correlation over a break is invalid; the flags 'b' in the data are not enough (e.g. UAT education chapter x0.22 in 2018, fire detections x0.20 in 2023). Spice 1, confidence high. => per indicator detect |median log ratio| > ln 2 between consecutive periods and cut the period range there.
7. **Counts of firms differ 2.6x depending on source.** INS "active enterprises per 1,000" vs ONRC "firms operating per 1,000": median ratio 2.555, rho 0.929, r 0.972 but Bucharest 63.8 vs 168.9 and Ilfov 77.0 vs 166.4 (seat effect, sole traders, firms without staff); Mehedinți 17.3 vs 56.6 and Caraș-Severin 18.2 vs 58.3 (ratio 3.3). Same ranking, different level: levels are not comparable between sources. Spice 2, confidence high.
8. **Pensioners are not "the old".** Census pensioners share vs 65+ share: r 0.933, rho 0.923 (n = 3,179 lau); median gap -3.1 points; at nuts3 median gap -3.7: Hunedoara 30.1 % pensioners vs 22.7 % 65+, Gorj 24.4 vs 18.7, Vâlcea 28.0 vs 22.3 (early-retirement/mining and industrial counties); lau extremes Rovinari 13.4 vs 6.8 (pensioner share above 65+ share by a factor of two), Cornereva 11.1 vs 21.2, Ceru-Băcăinți 18.9 vs 35.2 (opposite direction: older people without a pension). Spice 2, confidence medium (definition of "pensioner" in table 5.29 not read).
9. **Eurostat and INS natural change disagree by 1.2 per 1,000 on average**: r 0.965, rho 0.947, systematic +1.19; Vaslui -7.0 vs -3.1, Mehedinți -9.2 vs -6.1, Galați -6.8 vs -4.6, Iași -2.4 vs -0.8, Suceava -1.6 vs -0.5; Ilfov -0.1 vs +0.2. Same flows, different denominators (Eurostat residents on 1 January vs INS domicile): moldavian counties look much worse in one than the other. Spice 2, confidence medium (denominator inferred from catalog descriptions).
10. **Absent population (emigrants) goes with low turnout, and survives every control.** lau: absent_population_share 2021 x turnout: European 2024 rho -0.383, parliamentary -0.406, local -0.373, presidential r1 2025 -0.426 (n 3,181); partial (size) -0.39/-0.40/-0.38/-0.42, size+wealth -0.38/-0.38/-0.37/-0.41; within-county agreement 93-100 % of 41 counties. nuts3: rho -0.80 (EP), -0.78 (local), -0.62 (parl.), -0.52 (pres. r1), partial size+wealth -0.83/-0.81/-0.71/-0.63. Only 42 counties carry the nuts3 signal. This is largely mechanical (the electoral register includes people abroad, so turnout = voters/registered is deflated); already on the site (turnout-where-many-are-away). Spice 1, confidence high.
11. **Impossible values are in the source, not just rare:** turnout > 100 % in 30/25/15/11 UATs (latest periods), sewer ratio up to 3,025 %, `absent_population_share` negative in 490 UATs (a real signed quantity). Treat shares > 100 differently per indicator (ratio-of-lengths, turnout, dependency ratio). Spice 0, confidence high.
12. **Counts are dominated by the capital by orders of magnitude** (max/median of 14.5 million for mf turnover in caen D, 105,926 for cadastre apartments): any chart of a count at lau without log is a one-dot chart. 66 % of lau indicators have skew > 10. Spice 0.
13. **A third of lau indicators are > 50 % zeros** (314 of 1,009). Pearson on those measures the few non-zero places; Spearman has massive ties (rho 0.9989 between a count and its per-10k twin is just the shared zeros). 188 are >= 90 % zeros; they should be presented as presence (has it/does not) first. Spice 0.
14. **Census and the register disagree most in tiny places and institutions**: Șărmășag census 0-14 share 1.1 % (53 children in 4,772 residents) vs 16.4 % domicile; 65+ 41.4 vs 15.5 %. Moșna census 0-14 35.2 vs 17.4, Scânteia 35.5 vs 18.7 (these two also have the lowest turnouts: Moșna 10.2-12.6 %, Scânteia 12.2-15.7 %). Spice 1, confidence medium.
15. **Climate "observations" and RCP projections are the same map**: climate-uat hot_days vs roadapt hot_days_rcp85 rho 0.981 (nuts3) / 0.97 (lau); tmin_mean vs RCP4.5 temperature 0.973; the 36 `roadapt-*` indicators are one dimension (PC1 of lau rate space includes dry_spells rcp85 at -0.69). Any correlation of a projection with something else is a correlation with today's temperature gradient (elevation). Spice 0, confidence high.
16. **Election datasets are a single dimension repeated**: 126 `voters-age-sex-*` indicators (rho 0.98-0.9985 between elections for the same age/sex band; PC1 of all nuts3 rate indicators was 28 % and its top loadings were women 25-34 share in five elections before removing them). A correlation of "women 25-34 in the presidential vote" with X is the same as in the other four. Spice 0, confidence high.
17. **Median ratio expenditure/transfers 0.6 (lau)**: transfers per capita are 60 % of expenditure per capita in the median UAT; r 0.920, rho 0.874; Ariceștii Rahtivani spends 17,053 lei per inhabitant and receives 881, Oraș Ghimbav 9,038 vs 852, Oraș Otopeni 9,466 vs 902 (rich suburbs self-finance). Spice 1.
18. **Hospital beds: three INS/ministry series agree at 0.90-0.95 but Ilfov differs** (2.7 / 3.3 / 1.8 per 1,000 depending on source and year; Vaslui 3.9 vs 5.2). Spice 1.

## 3. Proposed site examples (two-sources; periods and n verified)

n at the stated periods: pensioners/65+ census 3,179 UATs; 65+ census vs domicile 3,179; living area 3,181; dwellings 3,181; farmland 3,181; enterprises ONRC vs INS 42; natural change 42; census vs Eurostat children 42; registered unemployed 42. (Also viable but not written: Eurostat vs INS hospital beds per 1,000, 2024, 42 counties; census 0-14 share vs INS 0-14 at lau 2021, n = 3,177.)

```json
[
 {
  "id": "pensioners-vs-over-65",
  "theme": "two-sources",
  "title": {
   "en": "Pensioners and people over 65: where do they differ?",
   "ro": "Pensionari și persoane peste 65 de ani: unde diferă?"
  },
  "question": {
   "en": "In the 2021 census, does the share of pensioners match the share of people aged 65 and over, municipality by municipality?",
   "ro": "În recensământul din 2021, ponderea pensionarilor se potrivește cu ponderea persoanelor de 65 de ani și peste, localitate cu localitate?"
  },
  "x": {
   "ref": {
    "datasetId": "ro-census-2021-activity-rates",
    "indicatorId": "pensioners_share"
   },
   "period": "2021"
  },
  "y": {
   "ref": {
    "datasetId": "ro-census-age-shares",
    "indicatorId": "share_65_plus"
   },
   "period": "2021"
  },
  "line": "identity",
  "level": "lau",
  "lookFor": {
   "en": "Places on the dashed line have the same share in both. Look at the places far above it (more pensioners than over-65s) and far below it, and at which counties they cluster in.",
   "ro": "Localitățile de pe linia punctată au aceeași pondere în ambele. Uitați-vă la cele de deasupra liniei (mai mulți pensionari decât persoane peste 65 de ani) și de dedesubt și la județele în care se grupează."
  },
  "caveats": [
   {
    "en": "Both come from the same census but measure different things: pensioners are people receiving a pension at any age (early, disability or survivor pensions), over-65s are an age band.",
    "ro": "Ambele provin din același recensământ, dar măsoară lucruri diferite: pensionarii sunt persoane care primesc o pensie la orice vârstă (anticipată, de invaliditate, de urmaș), cei peste 65 de ani sunt o grupă de vârstă."
   },
   {
    "en": "Very small places move a lot with a few people.",
    "ro": "Localitățile foarte mici se schimbă mult din cauza câtorva persoane."
   }
  ]
 },
 {
  "id": "over-65-census-vs-domicile",
  "theme": "two-sources",
  "title": {
   "en": "Share over 65: census or domicile records?",
   "ro": "Ponderea peste 65 de ani: recensământ sau evidența domiciliilor?"
  },
  "question": {
   "en": "Do the census (people actually living there) and the population register by domicile give the same share of people aged 65 and over?",
   "ro": "Recensământul (persoane care locuiesc efectiv) și evidența populației după domiciliu dau aceeași pondere a persoanelor de 65 de ani și peste?"
  },
  "x": {
   "ref": {
    "datasetId": "ro-census-age-shares",
    "indicatorId": "share_65_plus"
   },
   "period": "2021"
  },
  "y": {
   "ref": {
    "datasetId": "ro-population-age-structure",
    "indicatorId": "share_65_plus"
   },
   "period": "2021"
  },
  "line": "identity",
  "level": "lau",
  "lookFor": {
   "en": "Places on the dashed line agree. Places far from it are where who lives there and who is registered there differ most; check whether they are small places or ones with a care home or a university.",
   "ro": "Localitățile de pe linia punctată se potrivesc. Cele îndepărtate de ea sunt acolo unde diferă cel mai mult cine locuiește și cine are domiciliul; verificați dacă sunt localități mici sau cu cămin de bătrâni ori universitate."
  },
  "caveats": [
   {
    "en": "The census counts usual residents; the domicile series counts people registered there, including those living abroad.",
    "ro": "Recensământul numără rezidenții obișnuiți; seria după domiciliu numără persoanele cu domiciliul acolo, inclusiv pe cele care locuiesc în străinătate."
   },
   {
    "en": "The census date is 1 December 2021 and the domicile series is the 1 January 2021 snapshot.",
    "ro": "Data recensământului este 1 decembrie 2021, iar seria după domiciliu este situația la 1 ianuarie 2021."
   }
  ]
 },
 {
  "id": "living-area-census-vs-ins",
  "theme": "two-sources",
  "title": {
   "en": "Living space per person: census or housing stock?",
   "ro": "Suprafață locuibilă pe persoană: recensământ sau fond locativ?"
  },
  "question": {
   "en": "Do the census and the INS housing stock give the same living floor area per person in 2021?",
   "ro": "Recensământul și fondul locativ al INS dau aceeași suprafață locuibilă pe persoană în 2021?"
  },
  "x": {
   "ref": {
    "datasetId": "ro-census-housing-ratios",
    "indicatorId": "living_area_per_resident"
   },
   "period": "2021"
  },
  "y": {
   "ref": {
    "datasetId": "ro-housing-space-ratios",
    "indicatorId": "living_floor_area_m2_per_inhabitant"
   },
   "period": "2021"
  },
  "line": "identity",
  "level": "lau",
  "lookFor": {
   "en": "Places on the dashed line agree. Places above it have more living area per person in the housing stock than the census suggests; see whether they are suburbs or places with many empty or second homes.",
   "ro": "Localitățile de pe linia punctată se potrivesc. Cele de deasupra au mai multă suprafață pe persoană în fondul locativ decât arată recensământul; vedeți dacă sunt suburbii sau localități cu multe locuințe goale ori secundare."
  },
  "caveats": [
   {
    "en": "The denominators differ: census residents against the INS population by domicile.",
    "ro": "Numitorii diferă: rezidenții din recensământ față de populația după domiciliu a INS."
   },
   {
    "en": "In places with many people living abroad the domicile denominator is larger.",
    "ro": "În localitățile cu mulți oameni plecați în străinătate numitorul după domiciliu este mai mare."
   }
  ]
 },
 {
  "id": "dwellings-census-vs-stock",
  "theme": "two-sources",
  "title": {
   "en": "Dwellings per 1,000 people: census or housing stock?",
   "ro": "Locuințe la 1.000 de persoane: recensământ sau fond locativ?"
  },
  "question": {
   "en": "Do the census count of dwellings and the INS housing stock give the same number of dwellings per 1,000 people in 2021?",
   "ro": "Numărul de locuințe din recensământ și fondul locativ al INS dau același număr de locuințe la 1.000 de persoane în 2021?"
  },
  "x": {
   "ref": {
    "datasetId": "ro-census-housing-ratios",
    "indicatorId": "dwellings_per_1000_residents"
   },
   "period": "2021"
  },
  "y": {
   "ref": {
    "datasetId": "ro-dwelling-stock-per-capita",
    "indicatorId": "dwellings_stock_per_1000"
   },
   "period": "2021"
  },
  "line": "identity",
  "level": "lau",
  "lookFor": {
   "en": "Places on the dashed line agree. Look at the places where the stock figure is much lower or higher, and whether the gap follows the places that lost or gained residents.",
   "ro": "Localitățile de pe linia punctată se potrivesc. Căutați localitățile în care cifra din fondul locativ este mult mai mică sau mai mare și dacă diferența urmează localitățile care au pierdut sau câștigat locuitori."
  },
  "caveats": [
   {
    "en": "Census dwellings include empty and second homes; the stock series counts dwellings in the statistical register.",
    "ro": "Locuințele din recensământ includ cele goale și secundare; seria fondului locativ numără locuințele din registrul statistic."
   },
   {
    "en": "Per 1,000 residents against per 1,000 people by domicile: the denominators differ.",
    "ro": "La 1.000 de rezidenți față de la 1.000 de persoane după domiciliu: numitorii diferă."
   }
  ]
 },
 {
  "id": "farmland-declared-vs-land-use",
  "theme": "two-sources",
  "title": {
   "en": "Arable land and farmland declared for subsidies",
   "ro": "Teren arabil și teren agricol declarat pentru subvenții"
  },
  "question": {
   "en": "Do the share of arable land in the land registry and the share of the area declared in the farm subsidy agency's physical blocks agree?",
   "ro": "Ponderea terenului arabil din registrul funciar și ponderea suprafeței declarate în blocurile fizice ale agenției de subvenții agricole se potrivesc?"
  },
  "x": {
   "ref": {
    "datasetId": "ro-land-use-shares",
    "indicatorId": "arable_land_share"
   },
   "period": "2014"
  },
  "y": {
   "ref": {
    "datasetId": "ro-apia-agricultural-share",
    "indicatorId": "apia_blocks_share"
   },
   "period": "2025"
  },
  "level": "lau",
  "lookFor": {
   "en": "Places far from the line have much declared farmland without arable land in the register (or the reverse); look at the towns and the delta.",
   "ro": "Localitățile îndepărtate de linie au mult teren agricol declarat fără teren arabil în registru (sau invers); uitați-vă la orașe și la deltă."
  },
  "caveats": [
   {
    "en": "The land-use shares are for 2014 and the declared blocks for 2025; pastures and meadows count in the blocks but not as arable land.",
    "ro": "Ponderile pe categorii de folosință sunt din 2014, iar blocurile declarate din 2025; pășunile și fânețele contează în blocuri, dar nu ca teren arabil."
   },
   {
    "en": "Blocks can cross administrative boundaries.",
    "ro": "Blocurile pot traversa limitele administrative."
   }
  ]
 },
 {
  "id": "enterprises-ins-vs-onrc-counties",
  "theme": "two-sources",
  "title": {
   "en": "How many firms per 1,000 people: statistics office or trade register?",
   "ro": "Câte firme la 1.000 de persoane: institutul de statistică sau registrul comerțului?"
  },
  "question": {
   "en": "Do the INS count of active enterprises and the trade register's count of operating firms rank the counties the same way?",
   "ro": "Numărul de întreprinderi active al INS și numărul de firme în funcțiune din registrul comerțului ordonează județele la fel?"
  },
  "x": {
   "ref": {
    "datasetId": "ro-ins-business-per-1000",
    "indicatorId": "enterprises_per_1000"
   },
   "period": "2024"
  },
  "y": {
   "ref": {
    "datasetId": "ro-onrc-firms-per-1000",
    "indicatorId": "firms_operating_per_1000"
   },
   "period": "2026"
  },
  "level": "nuts3",
  "lookFor": {
   "en": "Look at how far apart the two scales are, and at which counties, such as the capital and its neighbour, are the furthest from the others.",
   "ro": "Uitați-vă cât de departe sunt cele două scări și care județe, precum capitala și vecinul ei, sunt cele mai îndepărtate de celelalte."
  },
  "caveats": [
   {
    "en": "Different things: the register counts every firm with an active registration, including sole traders and firms with no staff; INS counts enterprises with activity in the year.",
    "ro": "Lucruri diferite: registrul numără orice firmă cu înmatriculare activă, inclusiv persoane fizice autorizate și firme fără angajați; INS numără întreprinderile cu activitate în anul respectiv."
   },
   {
    "en": "X is 2024 and Y is the 2026 register; seat is not where the work is done.",
    "ro": "X este 2024, iar Y registrul din 2026; sediul nu este locul unde se lucrează."
   }
  ]
 },
 {
  "id": "natural-change-two-series",
  "theme": "two-sources",
  "title": {
   "en": "Natural change per 1,000: Eurostat or INS records?",
   "ro": "Spor natural la 1.000 de locuitori: Eurostat sau evidențele INS?"
  },
  "question": {
   "en": "Do the Eurostat natural change rate and the one Locatrix computes from INS births and deaths per 1,000 inhabitants by domicile agree in 2024?",
   "ro": "Rata sporului natural de la Eurostat și cea calculată de Locatrix din nașterile și decesele INS la 1.000 de locuitori după domiciliu se potrivesc în 2024?"
  },
  "x": {
   "ref": {
    "datasetId": "ro-population-change-nuts3",
    "indicatorId": "natural_change_rate"
   },
   "period": "2024"
  },
  "y": {
   "ref": {
    "datasetId": "ro-population-change-rates",
    "indicatorId": "natural_change_per_1000"
   },
   "period": "2024"
  },
  "line": "identity",
  "level": "nuts3",
  "lookFor": {
   "en": "Places on the dashed line agree. Look at which counties lie well off it and on which side.",
   "ro": "Județele de pe linia punctată se potrivesc. Căutați județele aflate departe de ea și de ce parte."
  },
  "caveats": [
   {
    "en": "The denominators differ (population on 1 January in Eurostat, population by domicile in the INS-based series), which shifts counties with many people abroad.",
    "ro": "Numitorii diferă (populația la 1 ianuarie la Eurostat, populația după domiciliu în seria bazată pe INS), ceea ce mută județele cu mulți oameni plecați în străinătate."
   }
  ]
 },
 {
  "id": "children-share-census-vs-ins-counties",
  "theme": "two-sources",
  "title": {
   "en": "Children in the population: census or Eurostat estimate?",
   "ro": "Copii în populație: recensământ sau estimare Eurostat?"
  },
  "question": {
   "en": "Do the census and the yearly Eurostat population estimate give the same share of children aged 0 to 14 in 2021?",
   "ro": "Recensământul și estimarea anuală a populației de la Eurostat dau aceeași pondere a copiilor de 0-14 ani în 2021?"
  },
  "x": {
   "ref": {
    "datasetId": "ro-census-age-shares",
    "indicatorId": "share_0_14"
   },
   "period": "2021"
  },
  "y": {
   "ref": {
    "datasetId": "ro-population-structure-nuts3",
    "indicatorId": "share_aged_0_14"
   },
   "period": "2021"
  },
  "line": "identity",
  "level": "nuts3",
  "lookFor": {
   "en": "Places on the dashed line agree. Counties below it have fewer children in the yearly estimate than in the census.",
   "ro": "Județele de pe linia punctată se potrivesc. Județele de sub ea au mai puțini copii în estimarea anuală decât în recensământ."
  },
  "caveats": [
   {
    "en": "The census counts residents on 1 December 2021; the Eurostat series is the population on 1 January 2021 by a different method.",
    "ro": "Recensământul numără rezidenții la 1 decembrie 2021; seria Eurostat este populația la 1 ianuarie 2021, calculată printr-o altă metodă."
   }
  ]
 },
 {
  "id": "registered-unemployed-two-measures",
  "theme": "two-sources",
  "title": {
   "en": "Registered unemployed: a count per inhabitants or a rate?",
   "ro": "Șomeri înregistrați: număr la locuitori sau rată?"
  },
  "question": {
   "en": "Do counties rank the same by registered unemployed per 1,000 residents and by the registered unemployment rate in December 2025?",
   "ro": "Județele se ordonează la fel după șomerii înregistrați la 1.000 de locuitori și după rata șomajului înregistrat în decembrie 2025?"
  },
  "x": {
   "ref": {
    "datasetId": "ro-registered-unemployed-per-1000",
    "indicatorId": "unemployed_registered_per_1000"
   },
   "period": "2025-12"
  },
  "y": {
   "ref": {
    "datasetId": "ro-registered-unemployment",
    "indicatorId": "unemployment_rate"
   },
   "period": "2025-12"
  },
  "level": "nuts3",
  "lookFor": {
   "en": "The ranking should agree; look at the scale difference (the two use different denominators) and which counties break the line.",
   "ro": "Ordinea ar trebui să fie aceeași; uitați-vă la diferența de scară (cele două folosesc numitori diferiți) și la județele care ies din linie."
  },
  "caveats": [
   {
    "en": "The count is divided by all residents (Eurostat population); the agency publishes its own rate with its own base.",
    "ro": "Numărul este împărțit la toți locuitorii (populația Eurostat); agenția publică propria rată, cu baza ei."
   }
  ]
 }
]```

## 4. What a general "what does the data show" mechanism must detect (rules with measured thresholds)

Run these checks on any chosen pair (and on any single indicator), in this order, and print a verdict line plus a "what to look at" line. Thresholds are from the data above.

1. **Same thing twice (derived twin / near-duplicate).** Rule: |rho| >= 0.95 AND (same dataset family or one is the per-capita/per-area/per-10k of the other, detected by key stem `x` and `x_per_*`, or ratio of the two is nearly constant) -> "These are the same quantity" and do not show as a finding. 980/1,861 nuts3 and 429/1,009 lau indicators have such a partner. Cross-source rate-rate pairs with |rho| 0.85-0.99 (table in section 1) -> offer the identity line and the median gap and ratio (ONRC/INS 2.55x; Eurostat natural change +1.19).
2. **Size (count x count).** Rule: both `aggregation = sum` -> warn; compute partial rho on population (rank partial). Verdict "mostly size" if |partial| < 0.5|rho| (59 % of nuts3 count pairs >= 0.7; 78 % at lau). Verdict "sign flips with size" if partial*rho < 0 (14 % nuts3). Offer the per-capita view automatically (switch both to per-1,000 / per-area). Mixed count-rate pairs: collapse in 18 % -> run the same test; rate-rate: 2 % -> run for completeness only.
3. **Heavy tail.** Rule: min >= 0 and (skew > 3 or max/median > 100) -> log or log1p axis. Measured: skew > 3 in 43 % (nuts3), 80 % (lau) of indicators; log1p reduces the median |r - rho| gap from 0.10 to 0.04 (nuts3) and 0.035 (lau) and fixes half of the gap > 0.2 cases. Show Spearman as headline, Pearson only on the transformed axis; if |r - rho| > 0.15 print "outliers or curvature drive the Pearson line".
4. **Zero-inflation.** Rule: zero share > 25 % (383 lau, 170 nuts3 indicators), >= 50 % (314 / 121), >= 90 % (188 / 48). >= 50 % -> report presence (share of places with any) and amount among non-zero places separately; do not fit one line; mention ties. For pairs both zero-inflated, restrict to places non-zero in at least one and say how many were dropped (n changes).
5. **Constant / mostly one value.** Rule: one value in >= 50 % of places (blood_transfusion_centres 98 %, saligny county-council 90 %) -> "too little variation to correlate".
6. **Impossible and signed values.** Rule per unit: unit '%' with max > 100 (8 lau, 4 nuts3 indicators: turnout 6 elections, sewer ratio, absent_population_share, dependency ratios) -> flag rows > 100 individually (turnout 30/25/15/11 UATs) and exclude or mark them in the fit; negative values where aggregation = `sum` and name is not a balance (natural_change, net_migration, recovered_payments, absent_population_share are legitimate signed). Show the geo ids.
7. **Series break / changing definitions (when the user picks two periods or a change).** Rule: for consecutive periods, median county ratio outside [0.5, 2] (297 steps, 160 indicators, 4 % of steps > 1.5x) -> "series break between A and B"; refuse change-over-time across it; for budget datasets default to the post-2018 window. Covid years 2019->2020 median x0.21-0.46 for spectators, closures, tourism: warn on 2020 and 2021 when comparing with another year.
8. **Period mismatch.** Rule: x and y periods differ by > 2 years or one is a projection (2071 windows: 36 lau indicators) -> state "2014 land use against 2025 declarations". Never pair a projection with an observed variable without the "same as today's temperature map" note (rho 0.97-0.98).
9. **Denominator mismatch.** Rule: units text differs in base ("per 1,000 residents" vs "per 1,000 inhabitants (domicile)"; per capita vs per worker) -> print both denominators; domicile-based rates inflate the denominator where emigrants are many (turnout, natural change, per capita budgets).
10. **Outlier places / leverage.** Rule: leave-one-out and leave-capital-out |Δrho| > 0.08 (2.2 % of county rate pairs; 0.137 max) -> name the place and show both rhos. At lau use robust z (median/MAD) > 6 to name the suspects: commuter-belt communes (Brebu Nou, Dumbrăvița, Giroc, Chiajna, Moșnița Nouă, Voluntari) and tiny places; flag places with population < smallest quartile cut (extremes: 24 % smallest quartile, 34 % largest). Bucharest/Ilfov are an end of the range in 51 % of county rate indicators: always run with and without RO321 and RO322.
11. **Shared latent axis.** Rule: compute PC1/PC2 of the rate indicators once (county: 23.6 % economic-urban, 17.5 % age; lau: 13 % urban-density-vs-ageing, 11 % economic activity) and report partial rho given PC1+PC2; "explained by development/age" if |partial| < 0.5|rho| (62 % of county rate-rate pairs at >= 0.7 collapse; 46 % below 0.3), "survives" otherwise (e.g. absent_population x turnout stays -0.8 at nuts3). The PCA must exclude the pair's own dataset and dedupe families first (voters-age-sex 126 and roadapt 36 dominate otherwise: PC1 28 % was just women 25-34 in five elections).
12. **Within-parent direction (Simpson).** Rule: per county with >= 15 UATs compute within-county r; report the share of counties agreeing in sign (lau finder pairs: min 0.68, 2 of 60 < 0.8) and label "holds inside counties" if >= 0.8, "county pattern, not local" if < 0.6, "reverses inside counties" if < 0.5. Use it only for rate pairs; for count pairs the size check dominates.
13. **Coverage / selection.** Rule: n < 1,500 at lau (105 indicators, concentrated in infrastructure, health, heritage) -> "towns only" or "places with a network"; print n of 3,181 and the rule that selected them (which UAT types are missing, from `places`). Multiple-testing note: with 1,861 county indicators there are 1.7 million pairs; 15 % have |rho| >= 0.7, so a headline needs the checks above, not significance.
14. **Stability.** Rule: if both indicators have the same period grid, recompute for the previous 2 periods and report the range of rho; reject if sign changes. Not run here at scale; only checked for the finder pairs by the builder.
15. **Two measures of one concept (two-sources mode).** When rule 1 fires with different datasets, switch the chart to identity-line mode and report ratio (median y/x), systematic gap, places furthest from the line, and the definition difference from the catalog (denominator, residents vs domicile, seat vs activity, census date vs 1 January).

Plain-language verdict template: "n places, level, period; relation: rises/falls/none (Spearman, size-adjusted); what it does when size and development are removed (survives / mostly size / mostly development); inside counties (same direction in k of m); which places drive it (named); data warnings (log scale used, n zeros, rows > 100, series break, period mismatch)". Never state a causal reading.

## 5. Data problems worth reporting (geo ids, values)

- Turnout > 100 % (AEP, latest 2024/2025): European max Bara 167.71 (30 rows > 100), local Bara 167.36 (25), parliamentary Poroina Mare 162.99 (15), r1 presidential Zimbor 124.09 and Fundata 124.09, Clejani 111.83, Gogoșu 109.59 (11); r2 max 145.69 (RO_143147, same place as r1 max). Lowest: Moșna 10.2-12.6 %, Scânteia 12.2-15.7 %, Grajduri 16.3-16.5 %.
- `sewer_to_water_network_pct` (2025): Lupac 3,025 %, Dărmănești 1,700 %, Bălăușeri 1,000 %, Corbu 506.7 %; 301 UATs > 100; Bucharest 149.5 % at nuts3. A ratio of lengths; not a "%" share. Catalog unit '%' is misleading.
- `absent_population_share`: unit '%' but -61.0 (Berceni) .. +61.2 (Moșna) at lau; nuts3 Ilfov -16.4 .. Vaslui 26.2.
- Șărmășag census 2021: 53 persons aged 0-14, 1,975 aged 65+ of 4,772 residents (RO_142881) while domicile population is 6,466: an institutional population; not an error, but any age-share correlation using census shares has this and other institutional places (Moșna, Scânteia: 0-14 share 35 % in census vs 17-19 % domicile) as leverage points.
- Series breaks inside datasets (nuts3 median ratio): county-council other_revenue_2016_2022 2017->2018 x114; PNRR projects expenditure 2023->2024 x47; UAT education chapter 2017->2018 x0.22; UAT `eu_amounts_2014_2020` 2016->2017 x16.9; `special_purpose_revenue_2000_2003` 2002->2003 x0.087; graduates arts_crafts 2010->2011 x0.088; fire_detections_modis 2022->2023 x0.197; immigrants 1994->1995 x4.35.
- Negative budget lines: county `recovered_payments` -28.9 M lei (41 counties negative), UAT `recovered_payments` -71.6 M lei (42 of 42), mf_equity -5.56 bn lei (one county), mf_deferred_income -0.82 bn; fine as accounting but not as "spending".
- Seat effects: mf_employees_per_1000 vs employees_per_1000 at lau: Mădârjac 0.6 vs 54.3, Boghești 0.8 vs 52.1, Bărbulești 0.0 vs 7.5 (firm seats elsewhere); ONRC vs INS firms 2.6x.
- Mixed periods inside "latest": 36 lau indicators are 2071 projection windows; 127 are census 2021; 8 are 1999.

## Summary: best findings (10 lines)

1. 73 % of indicators are counts; among strong county pairs 95 % are count-count and 59 % of them collapse (42.8 % to < |0.3|, 14 % flip) once population is controlled; rate-rate pairs almost never (2 %).
2. Two latent axes explain 41 % of county rate variation (economy/urban 23.6 %, age 17.5 %); holding them fixed removes more than half of rho in 62 % (528/849) of cross-dataset rate pairs at |rho| >= 0.7.
3. Bucharest is the maximum in 46 % (860/1,861) of county indicators and 54 % at lau; Ilfov or Bucharest is an end of the range in 51 % of county rate indicators; at lau the extremes are commuter-belt communes (Brebu Nou, Dumbrăvița, Giroc, Chiajna, Voluntari).
4. Data are skewed and zero-inflated: lau skew > 10 in 66 %, 31 % of lau indicators >= 50 % zeros (19 % >= 90 %); log1p cuts the Pearson/Spearman gap from 0.10 to 0.04 and fixes half of gaps > 0.2.
5. Same concept from two sources differs in level, not rank: ONRC firms per 1,000 are 2.55x INS enterprises (Bucharest 169 vs 64), Eurostat natural change +1.19 vs INS (Vaslui -7.0 vs -3.1), pensioners vs 65+ differ 3-4 points (Hunedoara 30.1 vs 22.7).
6. Near-duplicates are everywhere: 980 of 1,861 county indicators and 429 of 1,009 lau have a |rho| >= 0.95 partner; 126 voters-age-sex and 36 roadapt indicators are single dimensions repeated.
7. 4 % of county year-to-year steps are series breaks (x114 county-council other revenue 2017->2018; UAT education chapter x0.22 in 2018; fire detections x0.2 in 2023), 160 indicators over 60 datasets, budgets dominate.
8. Impossible values: turnout > 100 % in 11-30 UATs per election (Bara 167.7 %), sewer/water ratio 3,025 % (Lupac), absent_population_share negative in 490 UATs (commuter suburbs).
9. Absent population x turnout survives size, wealth and within-county checks (lau rho -0.37..-0.43, 93-100 % of 41 counties agree; county rho -0.52..-0.80) and is partly mechanical (the register includes emigrants).
10. A general analyser must run: duplicate check, size partial, log/zero/tail check, >100 and break checks, leave-capital-out, latent-axis partial (PC1+PC2), within-county agreement, coverage note; the rules and thresholds are in section 4.
