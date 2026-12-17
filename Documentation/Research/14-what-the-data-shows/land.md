# land: climate, environment, hazards, land, infrastructure, transport, tourism, heritage

Scripts: `/private/tmp/claude-501/s/948579416433/scratchpad/research/land/` (W.py/T.py = lau workbench, C.py = county workbench, t1..t24.py).
All numbers below are my own computations on the extract (lau n = 3,181 UATs unless stated; county n = 42). "cty" = Spearman on
county-demeaned ranks (within-county association), "pos a/b" = counties (>= 8 UATs) with a positive within-county rho.
"ctrl" = partial rho on ranks. Controls: logdens = log10 population density, own_rev = own revenue per inhabitant.
Nothing justice-sensitive was touched. Ethnic shares (identity) were used only as an explanation control at county level.

## 1. Nature of the data

**Climate (`ro-climate-uat`, ANM 1 km grid, 1961 to 2025)**. Five indicators, one value per UAT per year, 65 periods. Real 1 km
resolution, so within-county variation is genuine (altitude). 2025 tmax/hot_days correlate rho 0.98-0.99 with the 1996-2025
30-year mean, frost 0.88, but **precipitation only 0.53** (a single year is weather, not climate). hot_days: 0 to 89, median 45; 0 in
mountain communes (Borșa, Borca, Dămuc). tmax 8.1 to 20.1 degC. Warming 1991-2000 to 2016-2025: tmax median +2.0 degC (range +1.0 to
+2.6), hot days median +17.7 (range -0.1 to +34.7), frost days median -26. **Caveat (ANM README): the daily grid and observation window
change by year (1961 "18-18 UTC", 2025 tmax "06-18")**, so national means jump (tmax 15.4 in 1961, 13.8 in 1969, 17.0 in 2025); trust
the spatial pattern, be careful with the absolute trend. RO-ADAPT projections (6 families x RCP x percentile = ~50 keys) are one value
per UAT per scenario; not scanned further.

**Land (`uat-land-fund` 2014, `land-use-shares` 2014, `apia-*` 2025/2026, `cadastre-uat` 2024-02)**. Shares are well-behaved
(arable 0 to 96 %, median 46; forest median 17; built-up median 2.5 % with one 88 %). APIA: declared share median 45 %, blocks 58 %;
declared > blocks in 11 UATs (take-up up to 126 %). **Not an amount of money: APIA keys are hectares declared, not subsidy paid.**
Hectares per inhabitant (my derived "apia_ha_pc") is essentially farmland per head: rho 0.91 with agricultural land per head.
Cadastre registered-area share is broken in 213 UATs (> 100 %); see section 5.

**Protected areas / flood / fire / earthquakes**. protected_area_share and natura2000 are near-twins (r ~ 1); 31-34 % of UATs are 0.
flood_zone_share is the 10-year flood zone (large rivers only, 2017): 45 % of UATs are exactly 0, median 0.25 %, max 90 %. Counties:
Tulcea 35.7 %, Brăila 11.8, Ialomița 8.5. **Earthquakes are epicentres of M >= 2.5 in the UAT polygon**: 1973-2025 = 863 events in 210
UATs, 93 % of UATs are zero, the 2025 slice has 6 events in 5 UATs (useless as a cross-section). Buzău (342 events) and Vrancea (309)
hold 75 %; Gura Teghii 189, Nereju 122. Bucharest = 0 although it is the most exposed place to Vrancea shocks: **epicentre is not
exposure**, so "do people build in quake zones" cannot be answered. Fires (MODIS 78 % zero, VIIRS 56 % zero) are farmland burns, see
existing example.

**Infrastructure (INS)**. Water network km (2,833 UATs), sewer (1,807), gas (1,072), district heat (297). A missing UAT means "not
reported", most likely "no network", so presence is informative: among 2,861 communes 1,380 have sewer km > 0, 2,423 water, 751 gas
(1,481 / 438 / 2,110 without a record). Skew 20-45 for km, 2-4 for per-1000 ratios. sewer_to_water_pct > 100 % in 301 UATs
(Lupac 3025, Dărmănești 1700, Bălăușeri 1000). Water supplied: 96 UATs have exactly 0; Valea Mare 736 m3 per inhabitant (outlier).
Green space per inhabitant (319 towns) Cavnic 738, Buftea 723 m2 (outliers; median 21).

**Transport**. Rail stations/calls: 939 UATs have a train call, calls skew 12. Road programme keys are 92-99.9 % zeros (249 UATs have
programme road in use, 133 being built, 336 in preparation): usable only as a presence flag. EV stations: 95 % zero. City transit:
289 towns only. Cars/vehicles are county-level and shared with GDP (cars per 1000 ~ GDP rho 0.86): vehicle registrations are by
registration county, a wealth proxy, not a mobility measure.

**Tourism (SITUR 2026 + INS)**. SITUR bed places: 47 % zero, max 42,157 (Constanța area). INS accommodation places (1,700 UATs) vs
SITUR beds: r 0.99, rho 0.89, 41/41 counties (one measure from two registers). INS nights per 1000 inhabitants: 1,541 UATs, max
155,098 (Fundata), twelve UATs > 50,000 (resorts): any per-capita tourism ratio is a resort detector. Nights per bed-year median 7 %.
~40 of the ~60 SITUR keys are redundant sub-types of beds/units; units, spaces and beds are the same thing (rho > 0.9). Food units per
1000 and beds per 1000 correlate 0.70, but that is **the same SITUR register and seat**; a permutation null gives 0.01 so it is real
co-location, not an artefact.

**Heritage**. wikidata monuments and RAN archaeological sites are counts (skew 21-34, 19-52 % zero). Libraries: public libraries are
0/1 (max 3). Museum visitors only 530 UATs; performing institutions 65-94. Places of worship (INP 2014 list) skew 21.

**What cannot be measured here**: farm subsidy payments (no AFIR/APIA payments), altitude (use tmin/frost days as a proxy),
distance to a big city (use hospital_distance_km as a remoteness proxy), mortality from heat, utility coverage as a share of
households (only km).

## 2. Findings (best first)

Each: headline; keys; n, r, rho; partial rho (logdens | own_rev); within-county; stability; tests; spice 0-3; confidence.

**F1. Per-inhabitant grants beat geography only through the denominator: apia ha per head x Saligny per head is pure small-place
arithmetic** (spice 3, conf high). apia_ha_pc ~ saligny_allocated_per_inhabitant@2022-11, lau n = 3,091: rho 0.46, r 0.33, within-
county 41/41 positive. Looks like "farm places get the infrastructure money". Test: keep every UAT's population, shuffle the two
numerators (hectares and total lei) at random and recompute: null rho 0.49 (20 shuffles, min 0.46 max 0.51). With totals instead of
ratios: log(ha) ~ log(Saligny lei) partial on log pop = 0.09. Same for gas km per 1000 ~ Saligny per head: observed 0.36, null 0.51
(totals partial 0.07); sewer km per 1000: observed 0.18, null 0.43. **Existing example "pndl-and-saligny-same-places"**: observed
rho 0.44 vs null 0.48, the same-places pattern is explained by the shared denominator.

**F2. Saligny grants are near-flat per UAT: total lei scales with population^0.29 (PNDL II ^0.25)** (spice 3, conf high). n = 3,091
(Saligny), 2,884 (PNDL II). Median allocation 12.0 M lei; 25th-75th percentile 8.8-17.7 M; top 10 % hold 24 % of money. By population
class: <1,000 inhabitants 7.8 M lei total = 11,335 lei per head; 1-2k 9.5 M = 6,127; 2-4k 12.0 M = 4,346; 4-8k 14.5 M = 2,680;
8-20k 16.6 M = 1,515; >= 20k 24.7 M = 474. Extremes per head: Brebu Nou 47,641 lei (328 inhabitants), Bătrâna 33,613 (109);
lowest Bucharest 64, Ploiești 103, Iași 109. Money does not follow need: communes **without** a sewer record get the same total as
those with (median 11.3 M vs 11.8 M) and as gas-less vs gas communes (11.3 vs 12.4 M). Geography does not explain it: log(Saligny)
~ area partial logpop 0.10, forest -0.03, arable 0.03, flood 0.03, tmin 0.04. Within-county holds 41/41. Stability: allocation
snapshots 2022-11 only.

**F3. Distance to a hospital is the strongest geographic correlate of jobs and new building and it survives every control**
(spice 2, conf high). hospital_distance_km@2026 (mean straight-line distance, residents-weighted) ~ employed_share@2021: n 3,181,
r -0.30, rho -0.32; partial -0.23 (logdens), -0.32 (own_rev), -0.31 (tmin); within-county rho -0.33, **only 1/41 counties positive**.
~ dwellings completed per 1000 (2024): rho -0.26, partial -0.11 (logdens) / -0.25 (own_rev), within -0.26 (1/41), stable every odd
year 2015-2025 (-0.25 to -0.28). ~ exam mean (en_mean 2026, n 2,444): rho -0.29, within -0.27 (6/41), but halves to -0.14 (within
-0.10) once the 345 UATs with a hospital within 3 km are dropped, so schooling is largely a hospital-town effect while employment
(-0.24, 1/41) and new homes (-0.22, 4/41) are not. ~ doctors per 1000 -0.20; ~ births +0.12, ~ deaths +0.21 (partial on density
0.01: deaths result is density). Explanation tests: density removes about a quarter of employment's rho; a county dummy does not.
Reading: remoteness, not wealth, is the pattern (own_rev partial leaves it unchanged).

**F4. Climate is a stand-in for county; inside a county the warm lowlands are younger, not older (Simpson)** (spice 3, conf
high). hot_days@2025 ~ ageing_index@2026: n 3,181, rho +0.12, partial (logdens) +0.16; but county-demeaned **-0.18, only 11/41
counties positive**. hot_days ~ share 65+ (2026) +0.12 / -0.17 within. hot_days ~ deaths per 1000 (2025): rho +0.22 (partial on
age index 0.19, on density 0.30), county-demeaned **-0.06**, 15/41. tmax ~ deaths +0.19 / -0.07. So "hot places have higher mortality /
older people" is true across counties (the south and Bărăgan are older), and false inside counties. Stability: rho(hot_days, ageing)
= 0.21 (2014), 0.20 (2016), 0.18 (2018), 0.16 (2020), 0.15 (2022), 0.13 (2024), 0.12 (2026): the link is fading. Using the 30-year
normal instead of 2025 gives the same picture (hot 0.06 / -0.18).
Variance decomposition (rank R2, n 3,181 where all covariates exist): employed share: density alone 0.11, + 4 climate vars 0.20, + land
0.14, + hospital distance 0.15, all four 0.25, **county alone 0.31**, density + county 0.42, everything + county 0.45. Ageing: density 0.16,
+ climate 0.25, county alone 0.34. Deaths per 1000: density 0.30, + climate 0.38, county 0.25. Firms per 1000: density 0.02,
all geography 0.14, **county alone 0.38**. Born-here share: density 0.01, + climate 0.11, county 0.21. So climate adds 6-10 R2 points
over density but a county dummy adds more; climate mostly marks where the county is (south/east).

**F5. Tourism beds follow the mountains and avoid farmland far better than any social variable** (spice 2, conf high).
SITUR beds per 1000 (derived from sums, 3,179 UATs, 47 % zero) ~ arable share (2014): rho -0.50 (partial on density -0.51, own_rev
-0.51, forest -0.38), within-county -0.36, 1/41 positive; ~ apia declared share -0.45 / -0.35; ~ hot days -0.42 (partial -0.47,
within -0.31); ~ tmin -0.41; ~ forest +0.38 (within +0.25); ~ frost days +0.36; ~ protected share +0.24 (within +0.19). Of 576
geography x outcome pairs scanned (|rho| >= 0.12 then partialled), **the 8 strongest are all beds**; nothing social comes close.
Time: tourist nights per 1000 ~ arable share -0.21 (2016), -0.25, -0.26, -0.31, **-0.35 (2024)** n 1,549; protected share +0.10 to
+0.19. Scale effect: at county level arable ~ beds per 1000 -0.69, natura2000 ~ beds +0.66 (GDP partial 0.63 / 0.60), but at UAT
level protected is only +0.24 (the county number is mostly Tulcea, Brașov, Sibiu, Mehedinți).

**F6. Heritage does not pull tourists; beds per 1000 ~ monuments +0.19, ~ museums +0.25, ~ archaeological sites ~0** (spice 2,
conf medium). beds_pc ~ RAN sites per 100 km2: rho 0.04 (n 3,179); ~ RAN sites per head -0.02; ~ wikidata monuments per head +0.19
(partial 0.19, within 29/41); ~ museums per head +0.25 (within 38/41). Nights per bed-year ~ monuments 0.01. Places of worship
per head are the opposite: places_of_worship_2014 (count) per head ~ pensioners' share rho +0.37 (partial logdens +0.27, own_rev +0.35,
**within-county 39/41**), ~ ageing +0.26 (within 40/41), ~ employed -0.19. Caveat: both are per-head with small-pop noise
(density rho -0.47); needs the shuffle-null before publication.

**F7. Heat is climbing fastest exactly on the farmland plains** (spice 2, conf medium-high; level of the series is uncertain, ranking
is not). Change in hot days (mean 2016-2025 minus 1991-2000) ~ arable share +0.66 (n 3,181, partial 0.65, within 34/41), ~ forest
-0.54, ~ apia declared +0.48, ~ present hot days +0.84 (the hot places got hotter), ~ frost-day change -0.57. Change in tmax is
nearly uniform (p10 1.7, p90 2.2 degC) so the spatial spread comes from threshold effects (a place near 30 degC gains many hot
days). hot_days@2025 ~ apia declared share +0.50 (partial 0.50, within 34/41): farmland is where it is hot. Change in precipitation
~ ageing +0.41 (within 0.18; probably a north-west regional gradient, multiple-testing suspect).

**F8. Protected areas are unrelated to poverty, income, emigration or EU money** (spice 2, conf high). protected_area_share ~ own
revenue +0.06 (partial 0.00, within -0.02); ~ employed -0.02; ~ unemployed +0.03; ~ pensioners -0.07; ~ emigrants -0.03 (rho +0.01);
~ EU projects share +0.06; ~ PNDL II +0.02; ~ born-here 0.00; ~ births 0.00. n 3,181 (31 % zero). Forest share: own revenue -0.02,
unemployed +0.03, births -0.03, emigrants -0.09. Only tourism (F5) moves. The "protection kills development" and "protection
protects the poor" stories both find no support at UAT level. County level (n 42): protected ~ GDP rho +0.35 (partial density 0.50),
unstable.

**F9. Presence of a sewer/gas network is a poor-money place's mark, but only when you count the money per head** (spice 2, conf
high). Communes only (n 2,861). has_sewer ~ Saligny per head -0.23 (within **4/41** positive), has_gas -0.24 (6/41), has_sewer ~ VAT
per head -0.16 (5/41); has_sewer ~ log Saligny total +0.03; has_gas +0.06. **The sign flips to positive with km per 1000 (+0.35)**
and back to artefact under the shuffle null (F1). The robust facts: sewer presence ~ employed +0.21 (partial logpop 0.16, within
38/41); gas presence ~ employed +0.35 (39/41), ~ log population +0.31, ~ ageing -0.17, ~ born-here -0.17 (within 7/41 positive), ~
unemployed -0.18. i.e. connections follow jobs and size, not climate (tmin partial -0.11) and not wealth (own_rev +0.10).
Gas used per household (n 1,088) is **uncorrelated with cold**: frost_days ~ gas_supplied_household per head rho +0.03 (partial on
density +0.18, within 15/39); district heat per head ~ frost -0.12 (n 297). Use follows coverage and density (gas ~ logdens 0.48),
not need.

**F10. Flood and quake maps show no sign of being obeyed or ignored** (spice 1, conf high; null). flood_zone_share@2017 ~ dwellings
completed per 1000 (2024): rho +0.09 (partial density 0.01, cty 0.09, 28/41) and 2017/2021/2025 all 0.09-0.10; ~ residential permits
per head +0.06; ~ hotel permits -0.03; ~ own revenue -0.07; ~ PNDL II -0.12 (7/41); ~ Saligny -0.13 (8/41); ~ dwelling stock per
1000 -0.22 (within 8/41: flood-prone UATs have older/fewer homes). Earthquake epicentre (any since 1973, 210 UATs) vs dwelling stock,
new homes, permits, own revenue, ageing, emigration: all |rho| <= 0.06. Neither says "builders avoid hazards" nor the reverse; the maps
cover large rivers only and epicentre is not exposure.

**F11. Rail is a jobs-and-size feature and a "locals-only" marker** (spice 1, conf medium-high). has_rail (939 UATs) ~ employees per
1000 +0.26 (partial dens 0.23, within 40/41); ~ employed +0.25 (40/41); ~ born_here -0.21 (**2/41 positive**, partial -0.20); ~ sole
traders -0.18 (4/41); ~ turnover per employee +0.15; ~ emigrants +0.12 (37/41), ~ ageing -0.10 (not robust to density, partial
-0.02), ~ births 0.04. rail_train_calls_weekday ~ employees per 1000 rho 0.28, r 0.32 (40/41). Rail towns are where newcomers
arrive and from where people also leave (emigrants +0.12 rises with rail: it is a migration corridor, not a corrective). Programme
motorway presence ~ employees +0.19 (24/25), ~ new homes +0.17, ~ unemployment -0.12 (5/25 positive), ~ emigrants +0.04, ~ births
0.04: reverse causality cannot be excluded (routes planned to existing jobs). City transit departures per 1000 (n 289) ~ employees
per 1000 +0.29 (12/12 within-county), ~ hospital distance -0.40, ~ firms +0.33; stops per 1000 ~ nothing.

**F12. Farm "concentration" proxy: declared hectares per registered agricultural firm sits with fewer jobs, weaker exams, more
deaths** (spice 2, conf low-medium). avg_declared_ha_per_CAEN-A_filer (n 2,975, derived, seat caveat) ~ employed rho -0.34 (within
**2/41 positive**), ~ exam mean -0.38 (n 2,332, within 2/41), ~ firms per 1000 -0.34 (3/41), ~ new homes -0.29, ~ deaths +0.28 (39/41),
~ own revenue -0.13, ~ arable +0.36; partial on density keeps -0.27 / -0.28 / -0.36. Caveat: farmland held by firms seated
elsewhere inflates the ratio; declared ha is not payment. Related: APIA ha per inhabitant ~ deaths per 1000 +0.44 (within 40/41),
but shuffle null 0.46, and ~ hospital distance +0.45 (null not computed; partial on density 0.22): this is "empty farmland
villages", not subsidies. Take-up (declared / blocks, capped 150 %) ~ arable +0.66, forest -0.57, ~ employed -0.12, ~ new homes
-0.18, ~ exam mean -0.26 (10/41).

**F13. County fertility and heat: the colder counties have more births; a third of it is the Hungarian-majority counties** (spice
2, conf medium). nuts3 n 42: hot_days@2025 ~ TFR(2024) rho -0.47, r -0.47 (partial GDP -0.51, density -0.46, Roma share -0.54,
Hungarian share -0.44, all of Roma + GDP + density -0.57). ~ crude birth rate -0.45 (Hungarian share -0.30), ~ natural change -0.46
(Hungarian share partial -0.29, density -0.53), ~ median age +0.35, ~ crude death rate +0.43 (Hungarian share 0.26). ~ net
migration +0.09, ~ emigrants -0.11 (Hungarian share -0.29), ~ unemployment 0.08. Hot days ~ beds per 1000 -0.54 (GDP -0.64). Chance
of |rho| >= 0.3 at n = 42 is 5.8 %, >= 0.4 is 1.0 % (20,000 permutations), and ~200 county pairs were scanned, so treat single county correlations as leads.

**F14. County variables explain share of the variance far beyond "rural vs urban", so "which county?" should be a standing control**
(spice 1, conf high): section 4.

**F15. Two registers of beds agree almost perfectly (r 0.99), while the tourist-night measure disagrees on resorts** (spice 0-1).
accommodation_places_total (INS) ~ SITUR bed_places, n 1,699: r 0.99, rho 0.89 (41/41 counties). Nights per bed-year >100 % in none; max
99.97; median 7 %; zero in 10 %.

**F16. Within a county, the hot lowlands have fewer natives; across the country too** (spice 1, conf medium). hot_days ~ born_here
share (2021): rho -0.19 (partial -0.19, within -0.17, 12/41); tmin -0.18; frost +0.16. The mirror: hot_days ~ turnover per employee
+0.20 (within +0.19, 32/41, partial 0.18), arable +0.30, tmin +0.20; frost -0.16. Places with newcomers and high turnover per
employee are the lowland, rail and motorway places; seat-of-firm caveat for turnover.

**F17. Climate does nothing to emigration inside counties** (spice 0, conf medium). hot_days ~ emigrants +0.11 (31/41 positive
within), raw -0.03; frost -0.13 -> -0.07 within; tmax +0.12 within. n 3,181. Weak, direction unstable between raw and within.

Rejected / null (so the next agent does not repeat): hot_days or frost_days ~ own revenue (|rho| <= 0.09, within |0.05|), ~ unemployed
(<= 0.07), ~ births (<= 0.09), ~ new homes (<= 0.07); land use ~ births; forest ~ ageing 0.10 (partial 0.03); earthquakes
(any); flood vs money; protected vs money; motorway vs births/emigrants.

## 3. Proposed site examples

All level/period pairs verified to exist (periods lists in indicators.json). n at the stated pairs: lau 3,181 unless noted. Wording is
ask-and-point, no result, no coefficient.

```json
[
 {
  "id": "land-hot-places-and-age",
  "theme": "housing-environment",
  "title": {"en": "Are the hottest places the oldest?", "ro": "Sunt cele mai calde locuri și cele mai îmbătrânite?"},
  "question": {"en": "Do places with more days of 30 degrees or more in 2025 have an older population (ageing index 2026)?", "ro": "Localitățile cu mai multe zile de 30 de grade sau mai mult în 2025 au o populație mai îmbătrânită (indicele de îmbătrânire 2026)?"},
  "x": {"ref": {"datasetId": "ro-climate-uat", "indicatorId": "hot_days"}, "period": "2025"},
  "y": {"ref": {"datasetId": "ro-ageing-index", "indicatorId": "ageing_index"}, "period": "2026"},
  "level": "lau",
  "lookFor": {"en": "Compare the whole country with the places of one single county: does the slope keep its direction? Colour by county, then look at where the south sits.", "ro": "Comparați întreaga țară cu localitățile unui singur județ: panta își păstrează direcția? Colorați după județ și vedeți unde se află sudul."},
  "caveats": [{"en": "Heat is mostly a difference between counties, and the two maps change with altitude and distance from towns in different ways.", "ro": "Căldura diferă mai ales între județe, iar cele două hărți se schimbă diferit cu altitudinea și distanța față de orașe."},
              {"en": "One year of weather; the 30-year average gives a very similar map.", "ro": "Un singur an de vreme; media pe 30 de ani dă o hartă foarte asemănătoare."}]
 },
 {
  "id": "land-cold-places-and-gas",
  "theme": "housing-environment",
  "title": {"en": "Do colder places burn more gas?", "ro": "Ard locurile mai reci mai mult gaz?"},
  "question": {"en": "Is household gas supplied per inhabitant in 2025 higher where there are more frost days?", "ro": "Gazul furnizat gospodăriilor pe locuitor în 2025 este mai mare unde sunt mai multe zile cu îngheț?"},
  "x": {"ref": {"datasetId": "ro-climate-uat", "indicatorId": "frost_days"}, "period": "2025"},
  "y": {"ref": {"datasetId": "ro-natural-gas-per-capita", "indicatorId": "gas_supplied_household_m3_per_inhabitant"}, "period": "2025"},
  "z": {"ref": {"datasetId": "ro-local-budget-per-capita", "indicatorId": "own_revenue_per_capita"}, "period": "2024"},
  "level": "lau",
  "lookFor": {"en": "Whether need (cold) or connection (a network, richer places) lines up with use; rotate to see use against own revenue.", "ro": "Dacă nevoia (frigul) sau racordarea (o rețea, localități mai bogate) se aliniază cu consumul; rotiți graficul pentru a vedea consumul în funcție de veniturile proprii."},
  "caveats": [{"en": "Only the 1,088 places with a gas network are shown; gas is not the only fuel (wood, district heat).", "ro": "Apar doar cele 1.088 de localități cu rețea de gaze; gazul nu este singurul combustibil (lemne, termoficare)."}]
 },
 {
  "id": "land-cold-towns-and-district-heat",
  "theme": "housing-environment",
  "title": {"en": "Do colder towns distribute more district heat?", "ro": "Distribuie orașele mai reci mai multă căldură în sistem centralizat?"},
  "question": {"en": "Is the heat distributed per inhabitant in 2025 higher where winters have more frost days?", "ro": "Căldura distribuită pe locuitor în 2025 este mai mare unde iernile au mai multe zile cu îngheț?"},
  "x": {"ref": {"datasetId": "ro-climate-uat", "indicatorId": "frost_days"}, "period": "2025"},
  "y": {"ref": {"datasetId": "ro-heat-distributed-per-capita", "indicatorId": "heat_distributed_gcal_per_inhabitant"}, "period": "2025"},
  "level": "lau",
  "lookFor": {"en": "Whether the coldest towns sit at the top, and which towns lie far from the others.", "ro": "Dacă cele mai reci orașe se află sus și care orașe sunt departe de celelalte."},
  "caveats": [{"en": "About 300 places have district heating; the amount depends on how many homes are connected, not only on the cold.", "ro": "Aproximativ 300 de localități au termoficare; cantitatea depinde de câte locuințe sunt racordate, nu doar de frig."}]
 },
 {
  "id": "land-grant-per-head-or-per-commune",
  "theme": "public-money",
  "title": {"en": "Does the infrastructure programme pay by head or by commune?", "ro": "Programul de infrastructură plătește pe locuitor sau pe comună?"},
  "question": {"en": "Is the Anghel Saligny allocation per inhabitant (November 2022) much higher in small places, and how much of that is only the division by population?", "ro": "Alocarea Anghel Saligny pe locuitor (noiembrie 2022) este mult mai mare în localitățile mici și cât din asta este doar împărțirea la populație?"},
  "x": {"ref": {"datasetId": "ro-population-uat", "indicatorId": "population_domicile"}, "period": "2022"},
  "y": {"ref": {"datasetId": "ro-public-money-per-inhabitant", "indicatorId": "saligny_allocated_per_inhabitant"}, "period": "2022-11"},
  "level": "lau",
  "lookFor": {"en": "Use the logarithmic axes: if the allocation were the same per person the places would lie flat; see how steeply they fall and which large places sit at the bottom.", "ro": "Folosiți axele logaritmice: dacă alocarea ar fi aceeași pe persoană, localitățile ar sta orizontal; vedeți cât de abrupt coboară și ce localități mari se află jos."},
  "caveats": [{"en": "An allocation is a promise, not a payment; the very smallest places can receive a few projects that dominate the ratio.", "ro": "O alocare este o promisiune, nu o plată; cele mai mici localități pot primi câteva proiecte care domină raportul."}]
 },
 {
  "id": "land-far-from-hospital-employment",
  "theme": "hard-questions",
  "title": {"en": "Is it harder to find work far from a hospital?", "ro": "Este mai greu să găsești o slujbă departe de un spital?"},
  "question": {"en": "Is the employed share of residents (2021) lower in places farther from the nearest hospital (2026)?", "ro": "Ponderea persoanelor ocupate (2021) este mai mică în localitățile mai departe de cel mai apropiat spital (2026)?"},
  "x": {"ref": {"datasetId": "ro-osm-health-distance", "indicatorId": "hospital_distance_km"}, "period": "2026"},
  "y": {"ref": {"datasetId": "ro-census-2021-activity-rates", "indicatorId": "employed_share"}, "period": "2021"},
  "z": {"ref": {"datasetId": "ro-local-budget-per-capita", "indicatorId": "own_revenue_per_capita"}, "period": "2024"},
  "level": "lau",
  "lookFor": {"en": "Whether the pattern holds inside the same county and whether own revenue changes it; look at which places are far yet still well employed.", "ro": "Dacă tiparul se păstrează în același județ și dacă veniturile proprii îl schimbă; vedeți ce localități sunt departe și totuși au multe persoane ocupate."},
  "caveats": [{"en": "Distance to a hospital also stands for distance to a town, its shops and jobs; it is the place's remoteness, not the hospital itself.", "ro": "Distanța până la un spital înseamnă și distanța până la un oraș, magazinele și locurile lui de muncă; este izolarea localității, nu spitalul în sine."},
              {"en": "Straight-line distance, mean over residents; employment is from the 2021 census, distance from the 2026 map.", "ro": "Distanță în linie dreaptă, medie pe rezidenți; ocuparea provine din recensământul 2021, distanța din harta 2026."}]
 },
 {
  "id": "land-far-from-hospital-new-homes",
  "theme": "housing-environment",
  "title": {"en": "Are new homes built close to a hospital?", "ro": "Se construiesc locuințe noi aproape de un spital?"},
  "question": {"en": "Are fewer dwellings completed per 1,000 inhabitants in 2024 in places farther from a hospital?", "ro": "Se finalizează mai puține locuințe la 1.000 de locuitori în 2024 în localitățile mai departe de un spital?"},
  "x": {"ref": {"datasetId": "ro-osm-health-distance", "indicatorId": "hospital_distance_km"}, "period": "2026"},
  "y": {"ref": {"datasetId": "ro-dwellings-per-capita", "indicatorId": "dwellings_completed_per_1000"}, "period": "2024"},
  "level": "lau",
  "lookFor": {"en": "Whether the new homes cluster around towns; then switch the year to see if the picture is stable.", "ro": "Dacă locuințele noi se grupează în jurul orașelor; apoi schimbați anul pentru a vedea dacă imaginea este stabilă."},
  "caveats": [{"en": "Homes completed in a single year are few in small places, so the ratio jumps.", "ro": "Locuințele finalizate într-un singur an sunt puține în localitățile mici, deci raportul sare mult."}]
 },
 {
  "id": "land-archaeology-and-tourists",
  "theme": "housing-environment",
  "title": {"en": "Do tourists go where the archaeology is?", "ro": "Merg turiștii acolo unde este arheologia?"},
  "question": {"en": "Are overnight stays per 1,000 inhabitants in 2025 higher where there are more registered archaeological sites per 100 km²?", "ro": "Înnoptările la 1.000 de locuitori în 2025 sunt mai mari unde sunt mai multe situri arheologice înregistrate la 100 km²?"},
  "x": {"ref": {"datasetId": "ro-ran-sites-per-100km2", "indicatorId": "ran_sites_per_100km2"}, "period": "2025"},
  "y": {"ref": {"datasetId": "ro-tourism-intensity", "indicatorId": "tourist_nights_per_1000"}, "period": "2025"},
  "level": "lau",
  "lookFor": {"en": "Whether the places with the most nights are also those with the most sites, and what the resorts have in common.", "ro": "Dacă localitățile cu cele mai multe înnoptări sunt și cele cu cele mai multe situri și ce au în comun stațiunile."},
  "caveats": [{"en": "Only places with tourist accommodation report nights (about 1,500); a registered site is not necessarily one a visitor can see.", "ro": "Doar localitățile cu cazare turistică raportează înnoptări (aproximativ 1.500); un sit înregistrat nu este neapărat unul vizitabil."}]
 },
 {
  "id": "land-hot-fields",
  "theme": "housing-environment",
  "title": {"en": "Is farmland where it is hottest?", "ro": "Este terenul agricol acolo unde este cel mai cald?"},
  "question": {"en": "Do places with more hot days in 2025 declare a larger share of their area to APIA, and does rainfall change the picture?", "ro": "Localitățile cu mai multe zile caniculare în 2025 declară la APIA o pondere mai mare din suprafață, iar precipitațiile schimbă imaginea?"},
  "x": {"ref": {"datasetId": "ro-climate-uat", "indicatorId": "hot_days"}, "period": "2025"},
  "y": {"ref": {"datasetId": "ro-apia-agricultural-share", "indicatorId": "apia_declared_share"}, "period": "2025"},
  "z": {"ref": {"datasetId": "ro-climate-uat", "indicatorId": "precipitation_total"}, "period": "2025"},
  "level": "lau",
  "lookFor": {"en": "Whether hot, dry places sit at the top of the farmland axis, and which dry places are not farmed.", "ro": "Dacă locurile calde și uscate se află sus pe axa terenurilor agricole și care locuri uscate nu sunt cultivate."},
  "caveats": [{"en": "Declared area is what farmers claim, not what is cultivated; precipitation is a single year.", "ro": "Suprafața declarată este ce solicită fermierii, nu ce se cultivă; precipitațiile sunt pentru un singur an."}]
 },
 {
  "id": "land-two-registers-of-beds",
  "theme": "two-sources",
  "title": {"en": "Do the statistics and the tourism register count the same beds?", "ro": "Numără statistica și registrul turismului aceleași locuri de cazare?"},
  "question": {"en": "Do the INS bed places in 2026 and the bed places of the classified accommodation register in 2026 agree place by place?", "ro": "Locurile de cazare INS din 2026 și locurile din registrul unităților clasificate din 2026 coincid localitate cu localitate?"},
  "x": {"ref": {"datasetId": "ro-accommodation-uat", "indicatorId": "accommodation_places_total"}, "period": "2026"},
  "y": {"ref": {"datasetId": "ro-situr-accommodation", "indicatorId": "bed_places"}, "period": "2026"},
  "level": "lau",
  "lookFor": {"en": "Which places lie far from the diagonal, and whether the register or the statistics counts more there.", "ro": "Ce localități sunt departe de diagonală și dacă registrul sau statistica numără mai mult acolo."},
  "caveats": [{"en": "INS counts all units in the survey, the register only classified ones; only places in both appear.", "ro": "INS numără toate unitățile din cercetare, registrul doar pe cele clasificate; apar doar localitățile din ambele."}]
 },
 {
  "id": "land-hot-counties-and-births",
  "theme": "people",
  "title": {"en": "Do hotter counties have fewer children?", "ro": "Au județele mai calde mai puțini copii?"},
  "question": {"en": "Is the total fertility rate in 2024 lower in counties with more hot days in 2025, and does wealth explain it?", "ro": "Rata totală de fertilitate din 2024 este mai mică în județele cu mai multe zile caniculare în 2025, iar bogăția o explică?"},
  "x": {"ref": {"datasetId": "ro-climate-uat", "indicatorId": "hot_days"}, "period": "2025"},
  "y": {"ref": {"datasetId": "ro-fertility-nuts3", "indicatorId": "total_fertility_rate"}, "period": "2024"},
  "z": {"ref": {"datasetId": "ro-gdp-nuts3", "indicatorId": "gdp_per_inhabitant"}, "period": "2024"},
  "level": "nuts3",
  "lookFor": {"en": "Compare the partial correlation with r, then look at the coldest counties and ask what else they share.", "ro": "Comparați corelația parțială cu r, apoi priviți cele mai reci județe și întrebați ce altceva au în comun."},
  "caveats": [{"en": "Only 42 counties; heat here stands for the north versus the south and for several other regional differences.", "ro": "Doar 42 de județe; căldura reprezintă aici nordul față de sud și alte diferențe regionale."}]
 },
 {
  "id": "land-trains-and-jobs",
  "theme": "economy",
  "title": {"en": "Do trains stop where the jobs are?", "ro": "Opresc trenurile unde sunt locurile de muncă?"},
  "question": {"en": "Are there more employees per 1,000 inhabitants (2024) in places with more weekday train calls?", "ro": "Există mai mulți salariați la 1.000 de locuitori (2024) în localitățile cu mai multe opriri de tren într-o zi lucrătoare?"},
  "x": {"ref": {"datasetId": "ro-rail-service", "indicatorId": "rail_train_calls_weekday"}, "period": "2026-2027"},
  "y": {"ref": {"datasetId": "ro-employees-per-capita", "indicatorId": "employees_per_1000"}, "period": "2024"},
  "level": "lau",
  "lookFor": {"en": "The big stack of places with no train: which of them still have many employees?", "ro": "Grupul mare de localități fără tren: care dintre ele au totuși mulți salariați?"},
  "caveats": [{"en": "About two thirds of places have no train call, so the picture is a stack at zero; a call is a stop, not a destination.", "ro": "Aproximativ două treimi dintre localități nu au opriri de tren, deci imaginea este un grup la zero; o oprire nu înseamnă o destinație."}]
 },
 {
  "id": "land-warm-lowlands-and-newcomers",
  "theme": "people",
  "title": {"en": "Do the warm lowlands attract people from elsewhere?", "ro": "Atrag câmpiile calde oameni din alte părți?"},
  "question": {"en": "Is the share of residents born in the place itself (2021) lower where there are more hot days (2025)?", "ro": "Ponderea rezidenților născuți chiar în localitate (2021) este mai mică unde sunt mai multe zile caniculare (2025)?"},
  "x": {"ref": {"datasetId": "ro-climate-uat", "indicatorId": "hot_days"}, "period": "2025"},
  "y": {"ref": {"datasetId": "ro-census-2021-birthplace-shares", "indicatorId": "born_here_share"}, "period": "2021"},
  "level": "lau",
  "lookFor": {"en": "Whether towns and their neighbouring villages stand out, and whether the pattern repeats inside a single county.", "ro": "Dacă orașele și satele vecine ies în evidență și dacă tiparul se repetă într-un singur județ."},
  "caveats": [{"en": "Heat here also stands for low altitude and nearness to towns; the census counts residents, including recent arrivals in suburbs.", "ro": "Căldura reprezintă aici și altitudinea joasă și apropierea de orașe; recensământul numără rezidenții, inclusiv sosirile recente din suburbii."}]
 },
 {
  "id": "land-warm-places-and-turnover",
  "theme": "economy",
  "title": {"en": "Do warmer places have firms with higher turnover per employee?", "ro": "Au locurile mai calde firme cu cifră de afaceri mai mare pe angajat?"},
  "question": {"en": "Is turnover per employee of firms seated in the place (2024) higher where the mean daily maximum is higher (2025)?", "ro": "Cifra de afaceri pe angajat a firmelor cu sediul în localitate (2024) este mai mare unde temperatura maximă medie este mai mare (2025)?"},
  "x": {"ref": {"datasetId": "ro-climate-uat", "indicatorId": "tmax_mean"}, "period": "2025"},
  "y": {"ref": {"datasetId": "ro-mf-statements-ratios", "indicatorId": "mf_turnover_per_employee"}, "period": "2024"},
  "level": "lau",
  "lookFor": {"en": "Whether the highest turnover sits in warm places or in a few towns, and which sectors the outliers belong to.", "ro": "Dacă cea mai mare cifră de afaceri se află în locuri calde sau în câteva orașe și cărui sector aparțin valorile extreme."},
  "caveats": [{"en": "Firms are counted where their seat is, not where the work is done; one trading firm can move a small place.", "ro": "Firmele sunt numărate unde au sediul, nu unde se lucrează; o singură firmă de comerț poate muta mult o localitate mică."}]
 },
 {
  "id": "land-protected-areas-and-leaving",
  "theme": "hard-questions",
  "title": {"en": "Do protected areas push people to leave?", "ro": "Împing ariile protejate oamenii să plece?"},
  "question": {"en": "Are permanent emigrants per 1,000 inhabitants in 2025 higher in places with more of their area under protection, and does own revenue play a part?", "ro": "Emigranții permanenți la 1.000 de locuitori în 2025 sunt mai mulți în localitățile cu o pondere mai mare de arii protejate, iar veniturile proprii contează?"},
  "x": {"ref": {"datasetId": "ro-protected-area-share", "indicatorId": "protected_area_share"}, "period": "2025"},
  "y": {"ref": {"datasetId": "ro-domicile-migration-rates", "indicatorId": "emigrants_per_1000"}, "period": "2025"},
  "z": {"ref": {"datasetId": "ro-local-budget-per-capita", "indicatorId": "own_revenue_per_capita"}, "period": "2024"},
  "level": "lau",
  "lookFor": {"en": "The large group of places with no protected area against those fully inside one; whether the two groups look different on any axis.", "ro": "Grupul mare de localități fără arie protejată față de cele aflate integral într-una; dacă cele două grupuri arată diferit pe vreo axă."},
  "caveats": [{"en": "A third of places have no protected area at all, and emigrants are counted by permanent departure registration, not by who has left in practice.", "ro": "O treime dintre localități nu au nicio arie protejată, iar emigranții sunt cei cu plecare definitivă înregistrată, nu cei plecați în practică."}]
 }
]
```

## 4. What a general "what does the data show" mechanism needs (from this area)

1. **Shared-denominator null (permutation of numerators)**. Case: apia ha per head x Saligny per head rho 0.46, null from shuffled
   numerators 0.49 (F1); gas km per 1000 x Saligny per head 0.36 vs 0.51; "PNDL x Saligny same places" 0.44 vs 0.48. Counter-case
   where the same test passes: beds per 1000 x food units per 1000 0.70 vs 0.01. Show observed rho beside the null band when both
   axes are ratios with the same denominator; offer "show totals instead (log, partial on log population)". This is the single
   most valuable check: it reversed three of my conclusions.
2. **Between-county vs within-county (Simpson)**. Case: hot_days x ageing +0.12 across, -0.18 within; hot_days x deaths +0.22 vs
   -0.06; has_sewer x Saligny. Always show the pooled rho, the county-demeaned rho and "n of k counties agree in sign". Highlight
   when the sign flips.
3. **Variance decomposition by county**: R2 of county dummies alone (employed 0.31, ageing 0.34, firms 0.38, own revenue 0.27)
   against density (0.02-0.30), climate (+0.05-0.10). Say "x of the variation is which county the place is in" before any
   pairwise story. Add as a standing control, with partial rho on county dummies.
4. **Ratio vs total and log**. Per-head ratios blow up in 100-500 inhabitant places (Brebu Nou 47,641 lei/head). Offer log axes by
   default for skew > 5, rank (Spearman) next to Pearson (r vs rho gap > 0.2 flags tails: apia_decl x beds r -0.13 rho -0.45;
   beds x ownrev r 0.23 rho 0.28; agri turnover per ha r -0.03 vs rho 0.26).
5. **Zero-inflation**: 31-99 % zeros (protected, flood, rail, ski, road programme, earthquakes, EV stations). Show the share of
   zeros per axis, split "present vs absent" from "how much when present" (has_rail, has_sewer worked; km did not), and refuse a
   line when one axis is >90 % zeros (earthquakes 99.8 % in 2025).
6. **Weather vs climate and time**. One-year precipitation 0.53 with the 30-year mean; use normals; show the correlation by year
   (hot_days x ageing 0.21 to 0.12, arable x nights -0.21 to -0.35, hospital distance x new homes steady -0.27). A "stability strip"
   is more informative than a single coefficient.
7. **Proxy honesty labels**: epicentre != exposure; declared hectares != payment; seat != activity; domicile includes emigrants;
   straight-line distance. Every key could carry a one-line "measures / does not measure" shown next to the scatter.
8. **Scale (MAUP) warning**: same pair at county vs UAT (protected x beds +0.66 vs +0.24; hot x deaths 0.45 vs 0.22; arable x beds
   -0.69 vs -0.50). When a county scatter is shown, give the UAT rho if available.
9. **Multiple testing**: 576 pairs tested, 8 with |partial| >= 0.35 (all beds); at n = 42, chance |rho| >= 0.3 is 5.8 %, >= 0.4 is 1.0 %. Show
   "pairs tested in this view family" and a chance band; at n = 3,000 significance is meaningless (|rho| 0.05 is significant), use
   effect size and the within-county test instead.
10. **Dependent explanation test ("what explains it better")**: rank-R2 for density alone / + geography / + county, with the
    increment. Case F4: climate adds 6-10 points over density but county alone beats them.
11. **Outlier / error screen** with named places (Pișchia 4,125 %, Lupac 3,025 %) before computing r; drop-top-k influence
    (remove the 5 biggest residuals and report the change).
12. **Level of a control**: say which control did the work: for hospital distance x employment density removes about a quarter,
    own revenue nothing (so "remoteness, not wealth").

## 5. Data problems

- `cadastre-uat/cadastre_registered_area_share@2024-02`: 213 UATs above 100 %; Pișchia RO_158181 = 4,124.6 %, Brădeni RO_144376
  610.4, Călățele RO_56461 279.0, Poiana Vadului RO_6271 241.9, Scărișoara RO_7197 222.4, Municipiul Medgidia RO_60847 203.2. Existing
  example `hard-land-registration-and-eu-projects` uses this share; ranks survive but r and any line do not.
- `water-sewer-network-ratios/sewer_to_water_network_pct@2025`: 301 UATs > 100 %; Lupac RO_53167 3,025, Dărmănești RO_147937 1,700,
  Bălăușeri RO_115637 1,000, Corbu RO_84148 507. (sewer km larger than water km: a typing error or a different perimeter.)
- Outliers in per-capita utility keys: water_supplied_m3_per_inhabitant Valea Mare RO_69170 = 736.4 (median 26), Mănăstireni 442,
  Bănița 412; gas_supplied per inhabitant Ciulnița RO_93156 3,558.6, Vârșolț 2,782; green space Cavnic RO_106782 738, Buftea RO_100576
  723 m2/inhab.
- `land-use-shares` built-up share 87.9 % for Oraș Bălan RO_83464 and 82.4 % Oraș Victoria (mining towns; the 2014 land fund
  counts quarries as built-up). Land fund total vs area_km2: ratio 0.28 Gropeni, 0.32 Hamcearca, 2.11 Oraș Victoria (median 1.00):
  boundary changes between 2014 and 2026.
- APIA declared ha > blocks ha in 11 UATs (take-up up to 126 %), 15 UATs declare > 90 % of the area.
- `earthquakes-uat`: epicentres only; 2025 holds 6 events in 5 UATs; use the 1973-2025 sum (863 events, 210 UATs) or not at all.
  Buzău 342 and Vrancea 309 of 863 events.
- Climate grid: observation window and grid dimensions change between years (ANM README); national mean tmax 15.4 (1961) vs 13.8
  (1969) vs 17.0 (2025), hot days 31.7 (1963) vs 4.8 (1976, 1978) vs 58.9 (2024). Trend per UAT is usable for ranking, not for absolute
  warming. Bucharest RO-ADAPT comes as one value for six sectors.
- `museum-visitors` 530 UATs, `performing-institutions` 41-94 places: fine at county, useless at UAT.
- Redundancy: ~40 SITUR keys are sub-types of beds/units; INS accommodation places and SITUR beds r 0.99; protected vs natura 2000
  r ~ 1; apia_blocks vs declared; hospital distance vs beyond-5/10/20 km shares; city-transit routes/stops/departures.
- Cars (registered-vehicles, passenger-cars-by-age) are by registration county and track GDP (rho 0.86): not a mobility measure.

## Ten-line summary

1. Per-head x per-head pairs (apia ha, gas km, sewer km vs Saligny/PNDL per head) are denominator artefacts: shuffled-numerator null 0.43-0.51 vs observed 0.18-0.46; the existing "pndl-and-saligny-same-places" is 0.44 vs null 0.48.
2. Saligny allocation is near-flat per UAT (total ~ population^0.29): 7.8 M lei in places <1,000 (11,335 lei/head) vs 24.7 M in places >= 20,000 (474 lei/head); communes with and without a sewer record get the same total (11.8 vs 11.3 M).
3. Hospital distance (remoteness proxy) is the strongest robust geographic correlate: employed share rho -0.32 (1/41 counties positive), new homes -0.26 (stable 2015-2025), survives density, wealth, altitude.
4. Climate is a county in disguise: hot days x ageing +0.12 across, -0.18 within counties (11/41 positive); hot x deaths +0.22 vs -0.06; county dummy alone explains more (employed 0.31, ageing 0.34, firms 0.38) than density + climate + land.
5. Tourism beds follow mountains and avoid farmland (arable -0.50, hot days -0.42, forest +0.38; strengthens 2016-2024); the 8 strongest of 576 geography x outcome pairs are all beds; heritage (RAN, monuments) does not pull beds (rho 0.04 / 0.19).
6. Protected areas show no link with income, unemployment, emigration or EU money (all |rho| <= 0.07); flood zones and quake epicentres show no link with new building (rho +0.09, <= 0.06).
7. Gas use per household is uncorrelated with cold (rho 0.03); connections follow jobs and size, not need.
8. Hot days rose most on farmland plains (change vs arable rho +0.66, vs forest -0.54), median +17.7 hot days between 1991-2000 and 2016-2025.
9. County level: hot days x fertility rho -0.47 (n 42); controlling Hungarian share trims births/natural-change links by a third to a half.
10. Data defects: cadastre share 4,125 % (Pișchia) and 213 UATs > 100 %, sewer/water ratio 3,025 % (Lupac) and 301 UATs > 100 %, 2025 earthquakes only 6 events, climate grid windows change by year.
