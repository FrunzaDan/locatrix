# people: demographics, labour, housing, society (and how they relate to the rest)

Scripts: `/private/tmp/claude-501/s/948579416433/scratchpad/research/people/` (d.py, dx.py, an.py, scan.py, big.py, ver.py ...).
All numbers below are my own computations on the extract (lau = 3,181 UATs, nuts3 = 42 counties). "rho" = Spearman, "r" = Pearson,
"part" = partial Spearman after size (population density) and wealth (own revenue per inhabitant, GDP per inhabitant at counties),
"within" = share of counties (>= 8 UATs, 41 of them) where the within-county Pearson has the same sign as the national one.
Commune = UAT whose name has no "Municipiul"/"Oraș" prefix (2,862); town = Oraș (216); municipality = Municipiul (103). No such flag exists in
the data: I derived it from the name (worth a real `urban_status` attribute in the catalogue).

Derived variables I built (none exist as site indicators; most would be worth publishing, see section 4):
retention of 5-19 year-olds into 20-34 over 2011 to 2026; population change 2011 to 2025 (domicile); change in 65+ share 2011 to 2026;
births per 1,000 aged 20-39; share of ethnicity/religion in the census total; census pensioners per employed resident; share born in EU / outside EU.

---------------------------------------------------------------------------------------------------------------------------------

## 1. Nature of the data

### What the indicators really measure
- **Two populations coexist, and they differ by 3.1 million.** `population_domicile` (INS, 1 Jan, register of domicile: 22.14M for 2021)
  versus census usual residents (1 Dec 2021: 19.05M). Every "per 1,000 inhabitants" indicator on the site uses the domicile population as
  denominator (births, deaths, migration, housing stock, own revenue, ...), and the census-based ones use residents. The gap is not
  evenly spread: of the 3.09M gap, 2.24M sits in the 103 municipalities (domicile 10.12M vs census 7.89M = 22.1 %), 0.30M in towns (12.7 %),
  0.55M in communes (5.7 %). Medians of `absent_population_share`: communes 6.3, towns 14.5, municipalities 21.4 %. So "absent population"
  is mostly an **urban** register phenomenon (people registered in a city who live elsewhere, students, commuters, emigrants who never deregistered),
  not the village emigration the name suggests. Counties: Vaslui 26.2, Iași 22.1, Galați 21.3, Caraș-Severin 21.1, București 20.6 ... Giurgiu 1.6,
  Ilfov -16.4 % (more residents than registered).
- `absent_population_share` is a difference of two sources 11 months apart (domicile 1 Jan 2021 minus census 1 Dec 2021): range -61.0 (Berceni, Ilfov,
  residents far above registered) to +61.2 (Moșna, Iași). Negative values (490 UATs, 15.4 %, mostly Giurgiu 35, Ilfov 35, Cluj 30, Dâmbovița 27, Călărași 25, Dolj 25) are not errors, they are suburbanisation and register undercount (Ilfov: Berceni -61,
  Bragadiru -45.5, Chiajna -42.4, Dobroești -42.0; also Cârcea Dolj -55.2, Crevedia Dâmbovița -47.6).
- `ageing_index` (2026) and `population-age-structure/share_65_plus` (2026) are 1 January domicile-based; `census-age-shares` are census residents. Both are the
  same concept from two sources: r = 0.84 (ageing index vs census 65+), and municipalities look older in both.
- `employed_share`/`pensioners_share`/`unemployed_share_of_active` (census 2021) are shares of **residents** (so correct place of living).
  `employees_per_1000` and `jobs_per_employed_resident` count employees at the **seat of the employer** (INS firm-level), divided by domicile
  population or by census employed residents. Seat != workplace: Buchin (Caraș-Severin, 1,594 inhabitants, 572 employed residents) shows 1,942 employees
  = 3.40 jobs per employed resident; Ribița (Hunedoara) 3.12; Cristian (Brașov) 2.50; Ghimbav 2.01. 73 UATs exceed 1.0; the top 20 UATs hold 51 % of the
  5.09M employees (sum of UAT averages, which is only 66 % of the 7.69M census employed: the rest are farmers, self-employed, workers abroad).
- Census "unemployed" (ILO-like, residents) vs "registered unemployed" (ANOFM, per 1,000 residents or as a rate) vs LFS (NUTS2 only): three
  different things. At county level census unemployed share vs registered rate: r = 0.68 (2021-12 vs 2021, n 42), partial after the farming share only 0.40.
- Housing: `living_floor_area_m2_per_dwelling` (INS stock, yearly) and census `area per dwelling` are the **same quantity twice** (rho 0.998 at 2021);
  `dwellings_per_1000_residents` (census) vs `dwellings_stock_per_1000` (INS): rho 0.89, within 41/41. `public_dwellings_share` is zero in 636 UATs.
- Vital events are rates on tiny denominators: 2,624 of 3,148 UATs have **zero** infant deaths in 2025 (only 9 UATs above 40 per 1,000, one UAT 500 = 1 death
  of 2 births). `divorces_per_1000` = 0 in 1,047 UATs; `emigrants_per_1000` = 0 in 622; `immigrants_per_1000` = 0 in 1,173; `dwellings_completed_per_1000` = 0 in 1,250.
  Do not rank these rates at lau without a size filter, or use multi-year sums.
- Religion/ethnicity/mother tongue are **counts only** (identity, sum) on the site; no share indicators exist, so a count-vs-count example is just population size
  correlating with itself. `rel_none` has real zeros in 1,180 of 2,336 reporting UATs (small-cell suppression suspected), Roma ethnicity is 0 in 937 of 2,855
  (undeclared, not absent).
- Categorical stored as a number: `mayor-party/mayor_party` correlates +0.42 with Hungarian share in my scan. That is an arbitrary code, not a measurement. Any generic
  comparison tool must exclude nominal indicators from correlation.

### Distributions (lau, latest)
| indicator | n | median | p5 | p95 | max | note |
|---|---|---|---|---|---|---|
| share 65+ (2026) | 3181 | 19.0 | 12.2 | 28.9 | 46.8 Bătrâna (Hunedoara), 109 inhabitants | right tail of tiny villages |
| ageing index | 3181 | 140.5 | 62.5 | 316 | 1,125 Brebu Nou (166 residents) | extreme in micro-places |
| natural change per 1,000 | 3181 | -6.0 | -17.3 | +2.7 | -40.4 Pardoși (Buzău) | 78 % of UATs negative |
| births per 1,000 | 3181 | 6.8 | 3.3 | 12.3 | 29.0 | 9 zeros |
| emigrants per 1,000 | 3181 | 0.85 | 0 | 3.3 | 81.9 Moșna (Iași, 2025) | 622 zeros; spike = register clean-up (see 5) |
| absent population share | 3181 | 7.0 | -6.5 | 21.5 | 61.2 | both signs |
| employed share | 3181 | 34.6 | 22.4 | 45.3 | 61.4 Popești-Leordeni | |
| pensioners share | 3181 | 23.9 | 14.8 | 35.9 | 57.8 Pardoși | |
| jobs per employed resident | 3181 | 0.22 | 0.09 | 0.79 | 3.40 Buchin | seat of firm |
| occupied dwellings share | 3181 | 72.9 | 55.7 | 84.8 | 100 | min 19.0 Brebu Nou |
| living area per resident (census) | 3181 | 25.5 | 17.5 | 39.9 | 205 Brebu Nou | |
| persons per occupied dwelling | 3181 | 2.69 | 2.21 | 3.24 | 6.55 Bărbulești (Ialomița) | |
| dwellings completed per 1,000 | 3161 | 0.48 | 0 | 5.8 | 74.8 Tunari | zero-inflated, 10-year sum is better |
Population by domicile, 2011 to 2025, median UAT: -7.9 %; 40.6 % of UATs lost more than 10 %, 7.8 % lost more than 20 %, only 22.2 % grew.
National domicile total: 22.48M (2011), 22.14M (2021), 21.75M (2025).

### Series breaks / structure
- Domicile population has a step in **2005**: 116 UATs (>500 inhabitants) move by more than 25 % in a single year 2004-2006 (214 UATs in all 2003-2025). A trend or
  "change since 2002" computed across that year is not reliable; start at 2006 or later.
- Domicile population in the Moldova border counties inflates 2018-2023 and reverses 2024-2026 (section 5): the national series is flattered/distorted by a dozen UATs.
- LFS NUTS2 series: "latest period with >= 8 regions" is arbitrary for several: `employment_rate_yge65` = 2003, `unemployment_rate_y15_74_ed5_8` = 2010,
  `unemployment_rate_y15_74_ed0_2` = 2020 (values there bounce 2.0 to 21.6 %: confidence-flag noise), unemployment 15-24 = 2021. Check the `latestPeriod` per series before comparing.
- Census-2021-building-age is nuts3 only; the per-age-class building indicators (183 of them) are the same table cut many ways.

### Redundant indicators (same thing twice)
`population-age-structure` vs `census-age-shares` vs `ageing_index` (65+ share, 0-14 share: rho up to 0.95); `population-structure-nuts3` has ~70 age shares and 12 dependency
ratios (all one ageing dimension); `births_per_1000` equals `live_births_per_1000` in two datasets; `agriculture_employment_share` (agriculture-shares-nuts3) = my
employed_a/employed_total (r = 1.000); self-employed share of all employed = 0.99 correlated with farming share (self-employment in Romania is essentially farming);
census `area per dwelling` = INS `living_floor_area_m2_per_dwelling`.

---------------------------------------------------------------------------------------------------------------------------------

## 2. Findings (best first)

Spice: 0 none, 3 very. Confidence = how sure I am it is real and not a measurement artefact.

**F1. The ageing frontier crossed from the village into the city (spice 3, confidence high).**
In 2002 communes were 17.9 % 65+ (population weighted), municipalities 10.1 %. In 2026: communes 17.5 %, towns 17.2 %, municipalities 20.5 %.
(1992: 14.9/9.1/7.5; 2011: 17.7/12.4/12.0; 2021: 17.5/15.3/17.4.) Villages stopped ageing; cities aged 8.5 points in 15 years.
Median UAT change 2011 to 2026 by size of 2011 population: <1,500 -0.1 pp; 1.5-3k +0.2; 3-6k +0.6; 6-20k +2.8; >20k +9.1.
Census 2021 residents confirm it (median 65+ share municipalities 20.5 vs communes 19.0). Big cities 2011 to 2026: Timișoara 12.5 to 22.5, Brașov 13.6 to 23.2, Constanța 14.3 to 23.3,
Brăila 13.5 to 23.5, Cluj 13.4 to 20.4, Iași 10.9 to 17.9. Explanation tested: a convergence effect is real (change vs 2011 level rho -0.53, within 0/41 positive; holds in every size band -0.33 to -0.49) so
part is "oldest places had nowhere further to go"; but the size effect is the dominant one and is the 1980s urban in-migrant cohort reaching 65 (cohort effect, not migration). Existing example "Are villages older than towns?" only looks at 2021.

**F2. "Absent population" is a register-of-cities artefact, and it eats the other rates (spice 2, confidence high).**
See section 1: 72 % of the 3.1M gap is in municipalities. Test of what it correlates with at lau (n 3,181): turnout (all five elections rho -0.37 to -0.46; presidential r2 -0.46, partial -0.46 (size) and -0.46 (wealth);
sign negative in all 41 counties, median within-county r -0.36), official permanent emigrants per 1,000 (rho +0.31, within 41/41 positive), share born abroad (+0.29). **Not** with
ageing (rho -0.01), empty dwellings (+0.02), Roma share (-0.01). The "people away or older residents" explanation of low turnout fails: controlling the 65+ share leaves turnout~absent at -0.42 / -0.45.
Mechanical consequence: all domicile-denominated per-capita values are deflated where many are absent. Floor area per inhabitant (INS, domicile) vs per resident (census): rho 0.93 but the **ratio of the two is explained by
the absent share at rho -0.855** (urban -0.92, rural -0.83, within 0/41 positive). Own revenue per inhabitant, births per 1,000, etc. share the issue.

**F3. Housing stock grows regardless of people; there is no "remittance building boom" in the data (spice 2, confidence high).**
Dwelling stock 2014 to 2024: median +9.0 %, while median domicile population 2014-2024 fell. Dwelling growth minus population growth: median +15.9 pp and it is essentially unrelated to everything:
emigrants cumulated 2015-2025 per 1,000 (rho -0.02), absent share (-0.03), share born abroad (-0.04), ageing (+0.10), own revenue (+0.13). Completed dwellings 2015-2024 per 1,000 vs
cumulated emigrants per 1,000: rho +0.17 (r +0.05); vs share born abroad rho +0.01; vs absent share rho -0.13. New homes follow **population growth and jobs**: vs population change 2011-2025 rho +0.41 (r +0.74, within 41/41 positive),
vs census employed share rho +0.41 (within 41/41), vs log density +0.44. Floor area per dwelling grew 10.4 % (median 2014-2024) uniformly (rho with anything |0.08|). Caveat: Pearson +0.74 vs rho 0.41 = driven by the Giroc/Chiajna/Dumbrăvița suburbs.

**F4. Fertility follows community, not money or place type (spice 3 as identity x non-justice, confidence medium-high; ask-and-point only).**
Births per 1,000 aged 20-39 (mean of 2023-25 births over 2024 population; a proxy because INS gives no sex-by-age at UAT) vs: Roma ethnicity share (n 2,854) rho +0.38 (r +0.48), part(size) +0.39, part(wealth) +0.38, within 40/41 positive, stable
2015-17 / 2019-21 / 2023-25 (0.385 / 0.394 / 0.380). Pentecostal share rho +0.33 (r +0.47), part after Roma share +0.21. Orthodox share rho -0.24 (-0.12 after Roma). Hungarian/Reformed/Roman Catholic effects vanish after controlling Roma share
(+0.04, +0.05, -0.02). Own revenue per inhabitant rho -0.05; density -0.01; employed share -0.11; urban/municipality status explains 2 % of rank variance. Dose-response (median births per 1,000 aged 20-39): Roma share 0 = 26.6, <2 % = 27.5, 2-5 = 28.6, 5-10 = 31.6, 10-20 = 36.2, >=20 % = 43.9; Pentecostal share <1 % = 26.9, 1-3 = 29.9, 3-8 = 31.1, 8-20 = 34.9, >=20 % = 50.0.
County level: TFR vs Roma share rho +0.29 (n 42); mean age at childbirth vs Roma share **rho -0.76** (r -0.69, part(wealth) -0.75, no Bucharest -0.74): the county mean age at childbirth is almost a "young motherhood by region" map; vs GDP +0.39.
Caveat: Roma ethnicity is self-declared (undercount), counted as 0 in 937 UATs; ecological data, no statement about individuals.

**F5. Cities shrank; their rim communes grew (spice 2, confidence medium: domicile basis, partly inflated).**
Domicile pop 2011 to 2025: municipalities 10.38M to 9.72M (-6.3 %), towns -0.7 %, communes 9.75M to 9.69M (-0.6 %). Communes had natural decrease of 512k (2015-25) yet lost only 29k: net +480k movers into communes; municipalities
natural -251k, total -518k. Communes' net gain concentrated in Ilfov +100k, Timișoara belt (Timiș) +78k, Iași +76k (partly inflated, F10), Cluj +43k, Brașov +31k; communes lost most in Teleorman -49k, Olt -39k, Buzău -30k. Fastest: Dumbrăvița +344 %, Giroc +315, Chiajna +305, Florești +268.
Median UAT: municipalities -11.5 % vs communes -7.7 %. The usual "rural exodus" story is not what the domicile register shows for 2011-2025; the census 2021 vs register gap says the register overstates cities by 22 %.

**F6. Youth retention: towns do not hold their young better than villages (spice 2, confidence medium).**
Cohort 5-19 in 2011 to 20-34 in 2026 (domicile): median 92.2 % communes, 91.9 % towns, 90.3 % municipalities; 23.9 % of UATs retain >= 100 % (suburbs, cohort in-migration), 11.4 % retain < 80 %. Correlates (n 3,181): jobs: employed share rho +0.33 (within 37/41),
firms per 1,000 +0.30, area per dwelling +0.37 (41/41 within), absent share -0.19; non-religious share +0.38 (within 35/41, a proxy for educated/urban), Orthodox share -0.29. Own revenue rho +0.09 only. Extremes: Giroc 766 %, Chiajna 519 %
(suburbs) vs Boișoara 47 %, Bătrâna 31 %. Retention vs natural change +0.37. A school-leaver map: the places that keep 20-34s are the ones with space (large dwellings), firms and a rise in housing, not the richer budgets.

**F7. Roma share and employment: a Simpson pattern (spice 2, confidence high on the pattern).**
Roma share vs census employed share, n 2,855: r -0.26, rho +0.01 nationally (non-monotonic: median employed share 32.3 where Roma = 0, 37.2 for 0-5 %, 35.1 for 5-15 %, 29.6 for >= 15 %), but **within counties r is negative in 39 of 41** (median -0.34, range -0.65 to +0.11).
Same with pensioners share (within 1/41 positive; rho -0.21) and 65+ share (0/41). The nation-wide scatter hides a strong within-county relation, so any country-wide chart or coefficient is misleading; use the county-adjusted view.
Persons per occupied dwelling vs Roma share rho +0.32 (within 37/41), living area per resident -0.16 (within 1/41).

**F8. Natural decrease and "money": it is all age structure (spice 1, confidence high).**
Natural change vs transfers per capita rho -0.29; controlling 65+ share -0.08. VAT-shared amounts per capita vs 65+ share rho +0.45 (n 3,181, within 38/41, rural-only +0.42, urban +0.06); vs population change 2011-2025 -0.38 (within 1/41 positive; part(65+) -0.17): the VAT equalisation channel (and Anghel Saligny: pensioners share rho +0.30, partial +0.30 after own revenue, within 40/41)
goes to older, shrinking communes. Own revenue per inhabitant is unrelated to population change 2011-25 (rho -0.09) and to natural change after age (-0.14 to +0.11 flipping with the control). Local money does not follow people either way: local budget expenditure per capita vs migration rho +0.03.
Education spending per pupil vs 65+ share in 2000-2005: rho +0.39 (within 39/41), a denominator effect (fewer pupils), which has faded by 2024 (+0.13).

**F9. County development has one axis and it is farming (spice 1, confidence high).**
Agriculture share of employment 2021 (n 42): census unemployed share of active rho +0.85 (partial after GDP +0.62; registered unemployment only +0.61), employed share -0.80 (part -0.51), average state pension -0.65 (part after GDP -0.19), GDP -0.71.
Self-employment share 0.99 correlated: "self-employed" = farmers. Minimum-income beneficiaries per 1,000 vs registered unemployment rho +0.78 (part after GDP +0.64); vs GDP -0.65. Pension (state insurance) vs GDP +0.80 (n 42, no Bucharest +0.78): pensions track
lifetime wages, so poor counties stay poor into old age. Census unemployment is mostly a farming-county phenomenon, registered unemployment is an urban one.

**F10. A bulge of non-EU-born residents in Moldova-border communes coincides with domicile-population explosions (spice 3, confidence medium for the link, high for the data issue).**
All 10 UATs with > 10 % of residents born outside the EU are in Botoșani (6), Iași (3), Vaslui (1): Ripiceni 45.3 %, Vârfu Câmpului 42.6 %, Păltiniș 34.9 %, Hănești 26.3 %, Prisăcani 17.0 %. Their domicile population grew 2018 to 2025 by +38 % to +240 % while census residents are far below registered
(absent shares up to 61 %). Vârfu Câmpului (Botoșani): domicile pop 3,609 (2018), 7,247 (2021), 12,275 (2025), census 7,077; Municipiul Vaslui: 74.0k (2011), 134.6k (2021), 148.9k (2023), 131.7k (2026); census 63.0k. Then emigrants per 1,000 spike: Moșna (Iași) 66 (2024), 82 (2025);
Oancea (Galați) 65; the register is being cleaned. Born-outside-EU share vs population change 2018-2025: r +0.41 but rho +0.02 (ten places drive it). I can only say what the data shows (a registration surge in the same communes where residents were born in a non-EU state); the likely mechanism (citizenship/registration waves) is a hypothesis.

**F11. Returnees' map: born-in-EU share tracks cumulated emigration, Pentecostal communities and Roma-majority villages, not wealth (spice 2, confidence medium).**
Born in another EU country (share of residents, census 2021; median ~1.5 %, up to 10 %: Bărbulești Ialomița 10.3, Iaslovăț Suceava 10.2, Rebra Bistrița 10.1, Șoimi Bihor 9.5): vs official emigrants cumulated 2015-2025 per 1,000 rho +0.44 (within 38/41), vs absent share +0.31, vs Pentecostal share +0.22,
Orthodox -0.27, vs 0-14 share +0.26 (children born in Italy/Spain living there), own revenue -0.11, employed share -0.11. These are families that went abroad and came back, in rural/poor places.

**F12. Empty homes: household size and ageing, not emigration or holidays (spice 1, confidence high).**
Rank R2 for the empty-dwelling share (3,181): persons per occupied dwelling 0.22, log density 0.19, log population 0.18, 65+ share 0.15, cumulated emigrants 0.04, tourist nights 0.015 (n 1,541), absent share 0.000. All five together R2 0.25, + persons per dwelling 0.32. Within counties 65+ share and empty homes 38/41 positive but only in communes (rural rho +0.41, urban +0.13).
So places "left behind" by emigrants do not show empty dwellings; the census counts the dwelling as occupied whenever someone treats it as usual residence. Existing example "Empty homes where people left?" uses domicile population, which is the contaminated measure (F2).

**F13. Wealth does not set fertility or ageing in villages; it matters for jobs and firms (spice 1, confidence high).**
Rank R2 of own revenue per inhabitant: firms per 1,000 0.25, employed share 0.12, living area 0.10, 65+ share 0.08, births 0.003, popchg 0.007, retention 0.007. Density+wealth together: employed share 0.28, firms 0.28, 65+ 0.19, births 0.004. Legal urban status (commune/town/municipality)
explains <= 14.6 % of any outcome I tried (65+ share 0.9 %, employed share 7.5 %, divorces 11.4 %, absent 12.9 %, public dwellings 14.6 %); size/density do better (65+ 0.18, natural change 0.17, dwellings completed 0.19). The "urban-rural divide" is real mainly for public housing, divorces and the register gap, not for age, fertility or retention.

**F14. County TFR is higher where there are fewer homes per person (spice 1, confidence medium).**
TFR 2024 vs dwellings stock per 1,000 rho -0.56 (part after 65+ share -0.45, no Bucharest -0.54), vs share aged 65+ -0.37. TFR vs GDP rho -0.32, vs emigrants +0.06, vs farming share +0.20 (part after GDP -0.04). Highest TFR is Moldova/north counties with young population and large households; the housing-stock link is
the same shrinkage story. Mean age at childbirth vs GDP +0.39 (r +0.66).

**F15. Region of Romania matters more than wealth for young women's work (spice 2, confidence medium; n = 8 regions, only for reading).**
NEET 15-29, women (2025): Sud-Vest Oltenia 33.0, Sud-Est 32.5, Centru 31.6, Sud-Muntenia 31.6, Nord-Vest 22.3, Vest 18.3, Nord-Est 17.5, București-Ilfov 16.3; men 7.3 to 23.1. Poorest region (Nord-Est) has the second-lowest women NEET and 25-34 women employment 65.0 %
(Sud-Est 45.7, Sud-Vest 48.5, Centru 55.5). Employment rate 20-64 gap men minus women: București 8.5 pp, Nord-Vest 14.1, Nord-Est 23.4, Sud-Est 23.6. LFS is not available at county, so this cannot enter the correlation tool beyond NUTS2.

**F16. Pensioner burden is unrelated to local money but strongly related to who gets state money (spice 1).**
Census pensioners per employed resident (490 UATs have at least as many pensioners as employed residents, 0.95M people; national 0.57, median 0.69; extremes Pardoși 3.0, Gogoșu Dolj 2.3): vs own revenue per inhabitant rho -0.04;
vs Saligny allocated per inhabitant +0.36 (within 40/41); vs transfers per capita +0.23; vs population change -0.60 (within 1/41 positive); vs density -0.38.

**F17. Marriages are nowhere and everywhere (spice 0).** Marriages per 1,000: only 7 % of rank variance between counties (the lowest of any indicator I checked), no relation to density, ageing (-0.19) or money. Divorces concentrate in cities (rural median 0.37 per 1,000, municipalities 1.45) and with hospital day beds / bac pass rate (+0.47/+0.39, both proxies for town size, n 768/428).

**F18. Official emigrants and turnout (spice 2, confidence medium).** Cumulated 2015-2025 permanent emigrants per 1,000 vs parliamentary turnout (2024) rho -0.40 (part(wealth) -0.43, part(absent share) -0.31, urban -0.50); per-year `emigrants_per_1000` 2020 vs turnout 2020 -0.28 (part(65+) -0.20), 2024 -0.35 (part(65+) -0.28). Electoral lists contain people who left. 15 UATs show parliamentary turnout above 100 % (median absent share 2.8 %; presidential round 1: 11 UATs, median -4.2 %, i.e. places with more residents than registered voters). Over-100 % is therefore a suburb artefact (domicile register undercount), not fraud: it concentrates where the absent share is negative.

**F19. County structure of the indicators ("how local is it?").** Share of rank variance between the 41 counties: Orthodox share 0.52, firms per 1,000 0.39, 65+ share 0.35, turnout 0.34, non-religious 0.35, pensioners 0.33, employed share 0.31, ageing change 0.28, popchg 0.27, own revenue 0.27, absent 0.23, births proxy 0.21, retention 0.21, Roma share 0.22, density 0.22, public dwellings 0.14, divorces 0.11, marriages 0.07, infant deaths 0.03 (null expectation ~0.013).
Indicators with a low value are mostly noise; those with a high value are regional and a county-adjusted ("within county") view is required.

**F20. Housing size and age (spice 0, confidence high).** Counties: living area per resident vs GDP rho +0.53 (r +0.29), part(size) +0.58; persons per occupied dwelling vs GDP -0.33 (r -0.66, a leverage effect); share of buildings built after 2010 vs GDP +0.09 but vs population change 2011-25 +0.52 (r +0.75); share built before 1991 vs GDP +0.17; dwellings completed per 1,000 vs GDP +0.41, vs population change +0.78 (r 0.93).
Net migration rate 2024 vs completed dwellings rho +0.47 (r +0.79). New building follows demand, not the county's GDP.

**F21. Ageing change and "absent" (spice 1).** Places with higher absent share aged faster 2011-2026: rho +0.33 (part(size) +0.31, part(wealth) +0.35, within 39/41 positive, median within r +0.43), consistent with the missing being working-age. Hospital day beds and green-space share also correlate (+0.52, +0.37) but those are town-size proxies (n 768/319).

**F22. Sex ratio (spice 0).** Women per 100 men tracks the town hierarchy (hospital beds +0.54, density +0.39), not male emigration (county rho vs emigrants -0.12; r -0.45 driven by outliers).

Rejected / weak (so they can be warned about): fertility vs urban status (R2 2 %), migration vs wealth at counties (GDP 2014 vs net migration 2024 rho +0.10), TFR vs registered emigrants (+0.06), Hungarian share vs `mayor_party` (categorical code, meaningless), minimum-income benefit amount vs TFR (+0.54, mechanical: benefits scale with household size).

---------------------------------------------------------------------------------------------------------------------------------

## 3. Proposed site examples

Verified with n and period (lau 3,181 UATs, nuts3 42 counties). Theme names from the allowed set. Existing example pairs avoided (checked `existing_examples.tsv`: not the same x/y).
The `/* check: ... */` comments after each object are my verification numbers only; delete them (and never put coefficients in the texts) before pasting into correlations.json.

```json
[
 {
  "id": "ageing-frontier-2011-2026",
  "theme": "people",
  "title": { "en": "Where did the ageing frontier move?", "ro": "Încotro s-a mutat frontiera îmbătrânirii?" },
  "question": { "en": "Which places have a higher share of people aged 65+ in 2026 than their 2011 starting point would suggest?", "ro": "Ce localități au în 2026 o pondere a persoanelor de 65+ ani mai mare decât ar sugera punctul lor de plecare din 2011?" },
  "x": { "ref": { "datasetId": "ro-population-age-structure", "indicatorId": "share_65_plus" }, "period": "2011" },
  "y": { "ref": { "datasetId": "ro-population-age-structure", "indicatorId": "share_65_plus" }, "period": "2026" },
  "z": { "ref": { "datasetId": "ro-population-grid-uat", "indicatorId": "population_weighted_density" }, "period": "2021" },
  "level": "lau",
  "lookFor": { "en": "The places above the diagonal aged most; colour or rotate by density and compare the smallest villages with the large towns.", "ro": "Localitățile aflate deasupra diagonalei au îmbătrânit cel mai mult; urmăriți densitatea și comparați cele mai mici sate cu orașele mari." },
  "caveats": [
    { "en": "Population by domicile counts people registered in a place, not only those who live there.", "ro": "Populația după domiciliu cuprinde persoanele înregistrate într-un loc, nu doar pe cele care locuiesc acolo." },
    { "en": "Very small villages move a lot with a few people.", "ro": "Satele foarte mici se schimbă mult din cauza câtorva persoane." }
  ]
  /* check: n 3181, r .71 rho .69 partial(density) .63 */
 },
 {
  "id": "empty-homes-or-absent",
  "theme": "housing-environment",
  "title": { "en": "Do places with many people away have empty homes?", "ro": "Localitățile cu mulți oameni plecați au locuințe goale?" },
  "question": { "en": "Is the share of occupied dwellings in the 2021 census lower where more of the registered population was not counted as resident?", "ro": "Este ponderea locuințelor ocupate la recensământul din 2021 mai mică acolo unde o parte mai mare din populația cu domiciliul înregistrat nu a fost numărată ca rezidentă?" },
  "x": { "ref": { "datasetId": "ro-absent-population-share", "indicatorId": "absent_population_share" }, "period": "2021" },
  "y": { "ref": { "datasetId": "ro-census-housing-ratios", "indicatorId": "occupied_dwellings_share" }, "period": "2021" },
  "z": { "ref": { "datasetId": "ro-census-age-shares", "indicatorId": "share_65_plus" }, "period": "2021" },
  "level": "lau",
  "lookFor": { "en": "Whether the occupied share changes along the first axis, then turn to the share of older residents and see which axis the occupied share follows.", "ro": "Dacă ponderea locuințelor ocupate se schimbă pe prima axă, apoi rotiți spre ponderea persoanelor vârstnice și vedeți pe care axă o urmează." },
  "caveats": [
    { "en": "The absent share compares two sources eleven months apart, and is negative in commuter suburbs.", "ro": "Ponderea persoanelor absente compară două surse la unsprezece luni distanță și este negativă în suburbiile-dormitor." },
    { "en": "A dwelling counts as occupied in the census when someone treats it as their usual home.", "ro": "O locuință este ocupată la recensământ când cineva o folosește drept locuință obișnuită." }
  ]
  /* check: n 3181, r .01 rho .02 partial(65+) .02 */
 },
 {
  "id": "two-denominators-living-area",
  "theme": "two-sources",
  "title": { "en": "Same floor area, two denominators", "ro": "Aceeași suprafață locuibilă, doi numitori" },
  "question": { "en": "Does floor area per resident from the census match floor area per registered inhabitant from the housing stock, and where do they part?", "ro": "Corespunde suprafața locuibilă pe locuitor din recensământ cu cea pe locuitor înregistrat din fondul de locuințe și unde se despart?" },
  "x": { "ref": { "datasetId": "ro-census-housing-ratios", "indicatorId": "living_area_per_resident" }, "period": "2021" },
  "y": { "ref": { "datasetId": "ro-housing-space-ratios", "indicatorId": "living_floor_area_m2_per_inhabitant" }, "period": "2021" },
  "z": { "ref": { "datasetId": "ro-absent-population-share", "indicatorId": "absent_population_share" }, "period": "2021" },
  "level": "lau",
  "lookFor": { "en": "Points far from the diagonal; then see what the third axis says about those places.", "ro": "Punctele departe de diagonală; apoi vedeți ce spune a treia axă despre acele localități." },
  "caveats": [
    { "en": "One divides by people counted as residents in the census, the other by people registered by domicile.", "ro": "Unul împarte la persoanele numărate ca rezidente la recensământ, celălalt la cele înregistrate după domiciliu." }
  ]
  /* check: n 3181, r .92 rho .93, partial(absent) .98 */
 },
 {
  "id": "transfers-follow-natural-decrease",
  "theme": "public-money",
  "title": { "en": "Do transfers follow the places where deaths outnumber births?", "ro": "Urmează transferurile localitățile unde decesele depășesc nașterile?" },
  "question": { "en": "Do town halls where deaths exceed births receive more transfers per inhabitant, or is that about the share of older residents?", "ro": "Primăriile unde decesele depășesc nașterile primesc mai multe transferuri pe locuitor sau contează ponderea persoanelor vârstnice?" },
  "x": { "ref": { "datasetId": "ro-population-change-rates", "indicatorId": "natural_change_per_1000" }, "period": "2025" },
  "y": { "ref": { "datasetId": "ro-local-budget-transfers-per-capita", "indicatorId": "transfers_per_capita" }, "period": "2024" },
  "z": { "ref": { "datasetId": "ro-population-age-structure", "indicatorId": "share_65_plus" }, "period": "2025" },
  "level": "lau",
  "lookFor": { "en": "Compare the partial correlation with r: if it shrinks when the older share is held fixed, the third variable carries the link.", "ro": "Comparați corelația parțială cu r: dacă scade când ponderea vârstnicilor este fixată, a treia variabilă poartă legătura." },
  "caveats": [
    { "en": "Rates are per inhabitant by domicile and swing in tiny places.", "ro": "Ratele sunt pe locuitor după domiciliu și variază mult în localitățile mici." }
  ]
  /* check: n 3181, r -.25 rho -.29, partial(65+) -.08 */
 },
 {
  "id": "births-follow-money-or-age",
  "theme": "hard-questions",
  "title": { "en": "Do richer town halls have more births?", "ro": "Primăriile mai bogate au mai multe nașteri?" },
  "question": { "en": "Are births per 1,000 inhabitants higher where own revenue per inhabitant is higher, or does the share of older residents decide?", "ro": "Sunt nașterile la 1.000 de locuitori mai multe acolo unde veniturile proprii pe locuitor sunt mai mari sau decide ponderea vârstnicilor?" },
  "x": { "ref": { "datasetId": "ro-local-budget-per-capita", "indicatorId": "own_revenue_per_capita" }, "period": "2024" },
  "y": { "ref": { "datasetId": "ro-vital-rates-uat", "indicatorId": "live_births_per_1000" }, "period": "2025" },
  "z": { "ref": { "datasetId": "ro-population-age-structure", "indicatorId": "share_65_plus" }, "period": "2025" },
  "level": "lau",
  "lookFor": { "en": "Whether births line up with money on the first two axes, and which axis they follow when you turn the chart.", "ro": "Dacă nașterile se aliniază cu banii pe primele două axe și ce axă urmează când rotiți graficul." },
  "caveats": [
    { "en": "Births per 1,000 inhabitants depend on how many people are of childbearing age.", "ro": "Nașterile la 1.000 de locuitori depind de câte persoane sunt la vârsta fertilă." }
  ]
  /* check: n 3181, r -.03 rho -.04, partial(65+) +.04; rho(y,z) -.50 */
 },
 {
  "id": "saligny-and-pensioners",
  "theme": "public-money",
  "title": { "en": "Does Anghel Saligny money follow the pensioners?", "ro": "Banii Anghel Saligny urmează pensionarii?" },
  "question": { "en": "Are allocations per inhabitant higher where pensioners are a larger share of residents, whatever the town hall's own revenue?", "ro": "Sunt alocările pe locuitor mai mari unde pensionarii sunt o pondere mai mare din rezidenți, indiferent de veniturile proprii ale primăriei?" },
  "x": { "ref": { "datasetId": "ro-census-2021-activity-rates", "indicatorId": "pensioners_share" }, "period": "2021" },
  "y": { "ref": { "datasetId": "ro-public-money-per-inhabitant", "indicatorId": "saligny_allocated_per_inhabitant" }, "period": "2022-11" },
  "z": { "ref": { "datasetId": "ro-local-budget-per-capita", "indicatorId": "own_revenue_per_capita" }, "period": "2022" },
  "level": "lau",
  "lookFor": { "en": "Whether the pensioners' share or own revenue explains more of the allocations; look at the places far from the trend.", "ro": "Dacă ponderea pensionarilor sau veniturile proprii explică mai mult din alocări; priviți localitățile departe de tendință." },
  "caveats": [
    { "en": "Allocations per inhabitant are large in small places because the fixed costs of a project are shared by few people.", "ro": "Alocările pe locuitor sunt mari în localitățile mici pentru că un proiect are costuri fixe împărțite la puțini oameni." }
  ]
  /* check: n 3091, r .31 rho .30, partial(own revenue) .30, within 40/41 */
 },
 {
  "id": "turnout-and-official-emigrants",
  "theme": "civic",
  "title": { "en": "Do emigrants stay on the voter lists?", "ro": "Rămân emigranții pe listele electorale?" },
  "question": { "en": "Is turnout in the 2024 parliamentary election lower where more permanent emigrants were recorded per 1,000 inhabitants?", "ro": "Este prezența la alegerile parlamentare din 2024 mai mică acolo unde au fost înregistrați mai mulți emigranți permanenți la 1.000 de locuitori?" },
  "x": { "ref": { "datasetId": "ro-domicile-migration-rates", "indicatorId": "emigrants_per_1000" }, "period": "2024" },
  "y": { "ref": { "datasetId": "ro-turnout-parliamentary", "indicatorId": "turnout" }, "period": "2024" },
  "z": { "ref": { "datasetId": "ro-population-age-structure", "indicatorId": "share_65_plus" }, "period": "2024" },
  "level": "lau",
  "lookFor": { "en": "Whether turnout falls as recorded emigration rises, and whether older residents explain the pattern.", "ro": "Dacă prezența scade când emigrarea înregistrată crește și dacă vârstnicii explică tiparul." },
  "caveats": [
    { "en": "Recorded emigration is one year only, and turnout above 100 % appears where registered voters are fewer than residents.", "ro": "Emigrarea înregistrată este doar dintr-un an, iar prezența peste 100 % apare unde alegătorii înscriși sunt mai puțini decât rezidenții." }
  ]
  /* check: n 3181, r -.27 rho -.35, partial(65+) -.28 */
 },
 {
  "id": "emigrants-or-missing-residents",
  "theme": "two-sources",
  "title": { "en": "Do recorded emigrants match the missing residents?", "ro": "Corespund emigranții înregistrați cu rezidenții lipsă?" },
  "question": { "en": "Where more permanent emigrants were recorded in 2021, was a larger share of the registered population missing from the census count?", "ro": "Unde au fost înregistrați mai mulți emigranți permanenți în 2021, a lipsit din recensământ o pondere mai mare din populația înregistrată?" },
  "x": { "ref": { "datasetId": "ro-domicile-migration-rates", "indicatorId": "emigrants_per_1000" }, "period": "2021" },
  "y": { "ref": { "datasetId": "ro-absent-population-share", "indicatorId": "absent_population_share" }, "period": "2021" },
  "level": "lau",
  "lookFor": { "en": "Whether the two sources agree in cities and in villages, and the places where one is high and the other low.", "ro": "Dacă cele două surse sunt de acord în orașe și în sate și localitățile unde una este mare și cealaltă mică." },
  "caveats": [
    { "en": "Most people who work abroad never register as emigrants, so the first measure is a floor.", "ro": "Majoritatea celor care lucrează în străinătate nu se înregistrează ca emigranți, deci prima măsură este un minim." }
  ]
  /* check: n 3181, r .30 rho .25 (2021), 2025: rho .31; within 41/41 */
 },
 {
  "id": "housing-for-a-shrinking-population",
  "theme": "housing-environment",
  "title": { "en": "Housing for fewer people?", "ro": "Locuințe pentru mai puțini oameni?" },
  "question": { "en": "Do places where deaths exceed births have more dwellings per inhabitant, or does that depend on the older share?", "ro": "Localitățile unde decesele depășesc nașterile au mai multe locuințe pe locuitor sau depinde de ponderea vârstnicilor?" },
  "x": { "ref": { "datasetId": "ro-population-change-rates", "indicatorId": "natural_change_per_1000" }, "period": "2025" },
  "y": { "ref": { "datasetId": "ro-dwelling-stock-per-capita", "indicatorId": "dwellings_stock_per_1000" }, "period": "2025" },
  "z": { "ref": { "datasetId": "ro-population-age-structure", "indicatorId": "share_65_plus" }, "period": "2025" },
  "level": "lau",
  "lookFor": { "en": "How much of the link is left once the older share is held fixed.", "ro": "Cât din legătură rămâne după ce ponderea vârstnicilor este fixată." },
  "caveats": [
    { "en": "Dwellings are counted whether or not anyone lives in them.", "ro": "Locuințele sunt numărate indiferent dacă locuiește cineva în ele." }
  ]
  /* check: n 3181, r -.60 rho -.61, partial(65+) -.24 */
 },
 {
  "id": "farming-and-unemployment-county",
  "theme": "people",
  "title": { "en": "Is farming the hidden unemployment?", "ro": "Agricultura este șomajul ascuns?" },
  "question": { "en": "Do counties with a larger share of employment in agriculture also have more unemployed people among the active population, and is that just county wealth?", "ro": "Județele cu o pondere mai mare a ocupării în agricultură au mai mulți șomeri în populația activă și este doar vorba de bogăția județului?" },
  "x": { "ref": { "datasetId": "ro-agriculture-shares-nuts3", "indicatorId": "agriculture_employment_share" }, "period": "2021" },
  "y": { "ref": { "datasetId": "ro-census-2021-activity-rates", "indicatorId": "unemployed_share_of_active" }, "period": "2021" },
  "z": { "ref": { "datasetId": "ro-gdp-nuts3", "indicatorId": "gdp_per_inhabitant" }, "period": "2021" },
  "level": "nuts3",
  "lookFor": { "en": "Compare the partial correlation with r, and the counties far from the line, such as Bucharest and Ilfov.", "ro": "Comparați corelația parțială cu r și județele departe de linie, precum București și Ilfov." },
  "caveats": [
    { "en": "The census counts unemployed residents by a survey-like definition, not those registered at the employment agency.", "ro": "Recensământul numără șomerii rezidenți după o definiție apropiată de anchetă, nu pe cei înregistrați la agenția pentru ocuparea forței de muncă." }
  ]
  /* check: n 42, r .85 rho .85, partial(GDP) .62 */
 },
 {
  "id": "two-ways-to-count-unemployed",
  "theme": "two-sources",
  "title": { "en": "Two ways to count the unemployed", "ro": "Două moduri de a număra șomerii" },
  "question": { "en": "Do the registered unemployment rate in December 2021 and the census share of unemployed in the active population rank the counties the same way?", "ro": "Ierarhizează rata șomajului înregistrat din decembrie 2021 și ponderea șomerilor în populația activă la recensământ județele la fel?" },
  "x": { "ref": { "datasetId": "ro-registered-unemployment", "indicatorId": "unemployment_rate" }, "period": "2021-12" },
  "y": { "ref": { "datasetId": "ro-census-2021-activity-rates", "indicatorId": "unemployed_share_of_active" }, "period": "2021" },
  "z": { "ref": { "datasetId": "ro-agriculture-shares-nuts3", "indicatorId": "agriculture_employment_share" }, "period": "2021" },
  "level": "nuts3",
  "lookFor": { "en": "The counties where the two measures disagree, and what the third axis suggests about them.", "ro": "Județele unde cele două măsuri nu se potrivesc și ce sugerează a treia axă despre ele." },
  "caveats": [
    { "en": "One counts people registered at the employment agency, the other people who answered the census; neither counts people working abroad.", "ro": "Una numără persoanele înregistrate la agenția de ocupare, cealaltă pe cele care au răspuns la recensământ; niciuna nu numără pe cei care lucrează în străinătate." }
  ]
  /* check: n 42, r .68 rho .68, partial(farming share) .40 */
 },
 {
  "id": "children-and-homes-per-person-county",
  "theme": "people",
  "title": { "en": "More children where there are fewer homes per person?", "ro": "Mai mulți copii acolo unde sunt mai puține locuințe pe persoană?" },
  "question": { "en": "Do counties with a higher total fertility rate have fewer dwellings per 1,000 inhabitants, and is that the older population?", "ro": "Județele cu o rată totală de fertilitate mai mare au mai puține locuințe la 1.000 de locuitori și este vorba de populația vârstnică?" },
  "x": { "ref": { "datasetId": "ro-fertility-nuts3", "indicatorId": "total_fertility_rate" }, "period": "2024" },
  "y": { "ref": { "datasetId": "ro-dwelling-stock-per-capita", "indicatorId": "dwellings_stock_per_1000" }, "period": "2024" },
  "z": { "ref": { "datasetId": "ro-population-age-structure", "indicatorId": "share_65_plus" }, "period": "2024" },
  "level": "nuts3",
  "lookFor": { "en": "Compare the partial correlation with r and the counties at the edges of the cloud.", "ro": "Comparați corelația parțială cu r și județele de la marginile norului." },
  "caveats": [
    { "en": "Forty-two counties are few, and one or two can move the line.", "ro": "Patruzeci și două de județe sunt puține, iar unul-două pot muta linia." }
  ]
  /* check: n 42, r -.52 rho -.56, partial(65+) -.45 */
 },
 {
  "id": "vat-shares-and-older-places",
  "theme": "public-money",
  "title": { "en": "Does the shared VAT go to the older places?", "ro": "TVA-ul redistribuit ajunge în localitățile mai vârstnice?" },
  "question": { "en": "Do town halls with a larger share of residents aged 65+ receive more shared VAT per inhabitant, once density is held fixed?", "ro": "Primăriile cu o pondere mai mare a rezidenților de 65+ ani primesc mai mult TVA redistribuit pe locuitor, la aceeași densitate?" },
  "x": { "ref": { "datasetId": "ro-population-age-structure", "indicatorId": "share_65_plus" }, "period": "2025" },
  "y": { "ref": { "datasetId": "ro-local-budget-transfers-per-capita", "indicatorId": "vat_amounts_per_capita" }, "period": "2024" },
  "z": { "ref": { "datasetId": "ro-population-density", "indicatorId": "population_density" }, "period": "2025" },
  "level": "lau",
  "lookFor": { "en": "Whether the link holds in the villages and in the towns separately; start with the places far from the trend.", "ro": "Dacă legătura se menține separat în sate și în orașe; începeți cu localitățile departe de tendință." },
  "caveats": [
    { "en": "The shared amounts follow a formula based on population and other criteria, not on age.", "ro": "Sumele redistribuite urmează o formulă bazată pe populație și alte criterii, nu pe vârstă." }
  ]
  /* check: n 3181, r .52 rho .45, partial(density) .32 */
 }
]
```

Examples that need NEW derived indicators (propose to publish them, then use): retention of the 5-19 cohort into 20-34 (2011 to 2026) vs jobs/firms; population change 2011-2025 vs completed dwellings;
births per 1,000 aged 20-39 vs Roma / Pentecostal / Orthodox / Hungarian share (identity x non-justice; share indicators needed); born in the EU / outside the EU share vs absent share and population change 2018-2025;
mean age at childbirth vs ethnicity shares at county (rho -0.76 with Roma share); pensioners per employed resident vs Saligny.

---------------------------------------------------------------------------------------------------------------------------------

## 4. What a general "what does the data show" mechanism needs

Concrete cases from this area; each check changed a conclusion.

1. **Rank and value side by side, plus "leave the extremes out".** Completed dwellings vs population change: r +0.74 but rho +0.41 (suburbs). Born outside EU vs population change 2018-25: r +0.41, rho +0.02 (10 places). Absent share vs population change (counties): r -0.75 vs rho -0.35 (Ilfov).
   Show r, rho, n and the rho without the single most influential place, always.
2. **Partial correlation on named controls, offered by default: size (density or population) and wealth.** Natural change vs transfers: rho -0.29 becomes -0.08 once the older share is controlled. Births vs own revenue: -0.04 and still ~0 after: the answer is "nothing, but age explains births -0.50".
   Allow the user to choose the control (any indicator) and show how the coefficient moves; the tool should say "explained by X" when |partial| < |ρ| / 2.
3. **Within-parent sign test (Simpson).** Roma share vs employed share: nationally rho +0.01, within county negative in 39/41 (median -0.34). Share of births/ageing vs density: national and within-county can disagree. Compute and surface "agrees in x of 41 counties"; flag when national and within signs differ.
4. **Denominator integrity.** Domicile versus census population: floor area per inhabitant vs per resident differ by a ratio explained at rho -0.855 by the absent share. Any per-capita indicator should say which population it divides by, and the tool should warn when comparing two indicators with different denominators,
   and offer "per census resident" re-expression when both exist (2021 only).
5. **Tautology / same-source detector.** Shared numerator or denominator, same dataset (e.g. births per 1,000 vs natural change; census area per dwelling vs INS area per dwelling rho 0.998; self-employed share vs farming share 0.99): label "true by definition" and hide from "interesting" lists.
6. **Level of aggregation matters: county vs UAT.** Wealth explains 51 % of own revenue 2014 across UATs and almost nothing of births; at county level GDP explains average pension at rho 0.80 but not population change (+0.29). The tool should compute both when available and say when the sign flips.
7. **Change over time and lag.** The ageing story exists only as a change (65+ share 2011 vs 2026): the level in 2021 (existing example) shows cities younger than villages; the change shows the opposite for the trend. Offer "change between two periods" and "same indicator, two periods" (x@2011 vs y@2026) as first-class pairs, with a diagonal.
   Cumulate noisy rates over several years (emigrants 2015-2025 per 1,000 of 2015 population: rho vs born-in-EU +0.44 vs +0.30 for a single year).
8. **Zero-inflation and small-n warnings.** 2,624 of 3,148 UATs have zero infant deaths; 1,250 zero completed dwellings in one year. Warn when > 25 % of values are zero or tied, and when the denominator is below ~500 inhabitants; offer multi-year sums or a minimum-size filter.
9. **Variance decomposition (how regional is this indicator?).** Between-county share of rank variance 0.52 (Orthodox) to 0.03 (infant deaths). Show it: it tells the reader whether a UAT chart mostly shows regions.
10. **Which categorical/code indicators can be correlated.** `mayor_party` is a code (+0.42 with Hungarian share is nonsense). Exclude nominal indicators from the correlation engine.
11. **Share vs count.** Identity indicators are counts: two counts always correlate through population. The tool must offer "as share of the matching total" (ethnicity/religion/mother tongue/age groups/birthplace) automatically wherever a `_total` exists.
12. **Regression-style comparison of explanations.** My R2 table (urban status, density, population, wealth, all four) answered "is it density or wealth?" in one view (65+: density 0.16, wealth 0.08; employed share: wealth 0.12, both 0.28; firms: wealth 0.25, density 0.00). A "which explains more: A or B" chooser with rank-R2 of each and both would be the best single feature.
13. **Reference-line aware charts.** For same-unit pairs (x@2011 vs y@2026, census vs register) draw y = x; for ratios, mark 1.
14. **Stability.** Re-run on other periods automatically and say "holds in 3 of 3" (Roma share vs births: 0.385/0.394/0.380; absent share vs turnout across five elections -0.37 to -0.46).
15. **Narrative guardrail.** Tool output stays "what to look at" until the checks pass; wording should come from the check results (e.g. "the link almost disappears when older share is held fixed" appears only when partial < half).

---------------------------------------------------------------------------------------------------------------------------------

## 5. Data problems worth reporting

1. **Domicile population surge and reversal in Moldova border UATs.** Municipiul Vaslui (RO_161945) 94,185 (2015), 114,123 (2018), 148,926 (2023), 138,761 (2025), 131,722 (2026); census 63,035. Vârfu Câmpului (RO_39694, Botoșani) 3,609 (2018) to 12,275 (2025); census 7,077.
   Others with domicile > 1.3 x census and +40 % since 2018: Bogdana, Zăpodeni, Ferești (Vaslui), Drăgușeni, Hănești, Mihălășeni, Păltiniș, Vlăsinești, Adășeni (Botoșani), Oancea (Galați), Cozmești, Prisăcani, Scânteia (Iași). Per-1,000 rates and per-capita money there are understated. Scânteia 4,824 (2011) to 14,353 (2025), census 5,505.
2. **Emigration register spikes** (clean-up): Moșna (Iași) 82 per 1,000 in 2025, 66 in 2024; Oancea (Galați) 65; Ripiceni 48; Grajduri 47; Mihălășeni 45 (all 2024-2025), while the median UAT is 0.85. Immigrants: Suceveni 224.7 per 1,000. National permanent immigrants peak 65.7k (2018) and fall to 19.6k (2025); emigrants 8.7k (2008) to 55.0k (2025).
3. **Name collisions**: "Moșna" exists in Iași and Sibiu, "Păltiniș", "Popești" etc.; any text that names a UAT must carry the county.
4. **Seat of firm**: jobs per employed resident 3.40 Buchin (RO Caraș-Severin), 3.12 Ribița (Hunedoara), 2.50 Cristian (Brașov), 1.97 Jucu (Cluj), 1.95 Borș (Bihor): payroll seat, not workplace. `employees_per_1000` max 1,219 (Ghimbav).
5. **Series step in 2005** (116 UATs > 25 % jump between 2004 and 2006) in domicile population (ro-population-uat).
6. **Tiny-denominator ratios**: infant deaths 500 per 1,000 live births (Zorlențu Mare), ageing index 1,125 (Brebu Nou, 166 residents), occupied dwellings share 19.0 % (Brebu Nou), floor area per resident 205 m2 (Brebu Nou), Own revenue growth 2014-2024 +2,083 % (Călmățuiu De Sus), -46 % Izvoru Bârzii.
7. **LFS NUTS2 latest-period artefacts**: `employment_rate_yge65` latest with >= 8 regions is 2003; unemployment by education 2010/2020 with values 2.0 to 21.6 %. Treat as no recent data.
8. **Absent share sign**: negative in 490 UATs (15.4 %), counts per county Giurgiu 35, Ilfov 35, Cluj 30, Dâmbovița 27 (domicile undercount), maximum 61.2 (Moșna Iași); flag it as "net registered minus resident".
9. **Identity data holes**: Roma ethnicity 0 in 937 of 2,855 reporting UATs; non-religious 0 in 1,180 of 2,336: suppression of small cells vs true zero is not distinguishable. Share indicators for religion/ethnicity/mother tongue do not exist (only counts).
10. **Duplicates**: INS area per dwelling vs census area per dwelling (rho 0.998); `births_per_1000` appears in two datasets; `agriculture_employment_share` vs employment sector counts (r 1.000).

---------------------------------------------------------------------------------------------------------------------------------

## Summary (10 lines)
1. Ageing frontier crossed to cities: 65+ share (pop-weighted) communes 17.9 to 17.5 % (2002 to 2026), municipalities 10.1 to 20.5 %; median UAT change 2011-2026 is +9.1 pp above 20k, ~0 below 3k.
2. "Absent population" is urban: 2.24M of the 3.09M domicile-vs-census gap is in the 103 municipalities (22 % vs 5.7 % in communes); it is unrelated to ageing and empty homes, but tracks turnout (rho -0.46, negative in all 41 counties) and recorded emigrants (+0.31).
3. No remittance housing boom: dwelling growth minus population growth ~ 0 correlation with emigrants (-0.02), absent share (-0.03), born abroad (-0.04); new homes follow population growth and jobs.
4. Fertility follows Roma and Pentecostal community share (rho +0.38/+0.33, stable over 3 windows, 40/41 counties), not money (-0.05), density (-0.01) or urban status (R2 2 %); county mean age at childbirth vs Roma share rho -0.76.
5. Simpson: Roma share vs employed share is rho +0.01 nationally but negative in 39 of 41 counties (median -0.34).
6. Cities shrank (-6.3 %, 2011-25) while communes were flat despite natural decrease of 512k (net +480k movers in, Ilfov/Timiș/Iași/Cluj belts).
7. Natural decrease vs transfers is all age structure (rho -0.29 to -0.08); VAT shares go to older, shrinking communes (rho +0.45; popchg -0.38, within 1/41); Saligny money follows pensioners (+0.30, 40/41).
8. Moldova-border communes: >10 % non-EU-born residents in 10 UATs, all in Botoșani/Iași/Vaslui, with domicile population +38 to +240 % since 2018 and now reversing (Vaslui city 148.9k in 2023 vs 63.0k census residents).
9. County development is one farming axis: farm share of employment vs census unemployment rho +0.85 (partial after GDP +0.62), self-employed share = farm share (0.99).
10. Mechanism needs: r/rho/influence, partial on size+wealth, within-county sign, denominator warnings (domicile vs census), same-source detector, variance-between-counties, change-over-time pairs, count to share.
