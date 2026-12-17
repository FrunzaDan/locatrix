# Change over time — research report (`time`)

Scope: every category, viewed as change over time. Data: `long_nuts3` (all), `long_lau` through a 137-key subset
(`time/lau_sub.tsv.gz`, built from `time/lau_keys.txt`), plus flags scanned straight from
`src/UI/public/data/datasets/*` (`time/flags.tsv`). Scripts are in `research/time/`: conv.py, lauconv.py, denom.py,
covid*.py, leadlag*.py, eucum.py, stab3.py, stablau.py, census.py, resid*.py, verify.py. Every number below comes
from these scripts. Counties: n = 42 (incl. RO321 București, RO322 Ilfov). UATs: n up to 3,181.

## 1. Nature of the data, seen over time

**Coverage over time.** 1,595 indicators have nuts3 data. 561 of them have a single period (census 2021, OSM 2026,
SITUR, EU projects 2025-08). 942 have ≥ 8 periods. The long series (≥ 30 yearly points) are almost all INS TEMPO
"UAT" tables from 1990/1992: population by domicile and age, migration, housing stock, networks, health units, schools, ONRC
registrations, and local budgets from 1999. The economic series are short: GDP per inhabitant 2012–2024 (13 points, flag `b`
on 2012; gdp_total from 2010), GVA by sector 2000–2024, MF firm statements 2008–2025, INS business 2008–2024. Monthly
series: registered unemployment 2018-08 → 2026-06, minimum income 2018–2023. Quarterly: CNAS doctors 2021–2026.
Elections: 4–5 points each (2009/2012 → 2024/2025). **There is no wage or earnings series at any level, no
vaccination series, and no 2011 census table.** "2011 vs 2021" can only use INS annual series that were rebased at the
census (dwellings, living floor area) or population by domicile.

**Period labels mean different things.** Stocks are dated 1 January (population, age structure). Flows cover the calendar
year (migration, deaths, budgets). Some data use school years ("2025-2026"), month codes ("2026-06"), quarters
("2021-Q1"), census years or 30-year climate windows ("1971-2000"). Section 4 shows that this changes results.

**Flags found (whole published data, `time/flags.tsv`).** b: 1,532 row groups, mostly NUTS2 LFS series (2002, 2003,
2005, 2010, 2021). At nuts3: `ro-gdp-nuts3` b 2012 (all 42), `ro-population-change-nuts3` b 2011–2012,
`ro-employment-nuts3` and `agriculture_employment_share` b 2004. Dwelling stock, living floor area and housing ratios are
flagged `census_rebased` at 1991/2001/2011/2021 (lau 30,885 rows), so any change window that spans a census year
mixes two bases. `caen_rev3` 2025 (MF by CAEN section; 2025 is not comparable by sector), `definition_changed` 2019
(offences), `reference_date_changed` 2001 (migration), climate `grid_and_day_changed` 2023.
**Breaks that are not flagged:** see section 5. The main ones are the Eurostat population rebase in 2022, the 2018
local-budget break, the "paper population" in domicile counts, and UAT splits between 2001 and 2011.

**Shapes of change.** Money per inhabitant (own revenue, expenditure, transfers) grows roughly ×5–×10 in nominal lei over 20
years, so a % change of money is mostly inflation. Compare logs or ranks, or compare to the national value. Population change
by UAT is very skewed. 2011→2021 by domicile: 77 % of UATs lost population (2,448 of 3,181), median −5.3 %,
p10 −14.1 %, p90 +6.1 %. 251 UATs lost more than 15 %. Suburban rings tripled: Dumbrăvița +222 %, Chiajna +205 %,
Florești +192 %. Some gains are not real (see the paper population). 2014→2024: 79 % losing, median −6.3 %.

**Redundant series.** `deaths-by-cause-county/deaths_all_causes` = `vital-events-uat/deaths` (identical from 2015)
≈ Eurostat `population-change-nuts3/deaths` (≈ 0.5 % lower). Eurostat population (usual residence) and INS domicile
population differ by ≈ 2.6 M nationally (19.04 M vs 21.75 M in 2025). The gap is emigrants still registered at home.
Residence arrivals equal residence departures nationally in every year (internal moves only).

## 2. Findings (best first)

**F1. Temporary-residence registrations jump in every local-election year, and turnout is highest where they jump
(spice 3, confidence high).**
Key: `ro-residence-migration-uat/residence_arrivals` and `ro-residence-migration-rates/residence_arrivals_per_1000` ×
`ro-turnout-local/turnout`, lau. National residence arrivals: 2015 190k, **2016 231k**, 2017 192k, 2019 202k,
**2020 279k**, 2021 179k, 2023 202k, **2024 273k**, 2025 201k. The three local-election years stand out.
Election-year excess = rate(t) − mean(rate(t−1), rate(t+1)), set against local turnout in the same year (n = 3,181):
2016 ρ +0.53, partial ρ (log pop, density, own revenue/inh, share 65+) +0.39, positive within 40/41 counties.
2020 ρ +0.70, partial +0.56, 41/41. 2024 ρ +0.65, partial +0.48, 40/41.
**Placebo:** the same excess in non-election years against the next local turnout: 2018 → 2020 partial −0.07 (8/41);
2022 → 2024 partial −0.04 (8/41). So the link is specific to election years.
Extreme cases: Bara (RO_155662, Timiș, ≈ 310 inhabitants by domicile) had residence arrivals of 971 per 1,000 in 2020
and 722 per 1,000 in 2024, against ≈ 10 per 1,000 in the years between; its local turnout was 205 % (2020) and
167 % (2024). Secaș (RO_158608) had 810 per 1,000 in 2020 and Brebu Nou (RO_51662) 530 per 1,000 in 2020.
Mayor's party changed (continuity code 2) vs kept (1): median excess 4.97 vs 3.42 per 1,000 (2020) and 3.49 vs 2.21 (2024).
Partial ρ given log population: +0.10 (2020) and +0.13 (2024). This is small but has the same sign in both years.
Explanation tested: small places have high turnout and noisy rates (excess vs log pop ρ −0.48). The partial ρ controls for
this and stays at +0.5. Part of the link is mechanical: voters who register a residence are counted as voters there,
while the registered-voter base is by domicile. That is a plausible source of the turnout > 100 % rows (44 UATs in
2020, 25 in 2024). This is ecological and says nothing about any individual voter. Site wording must stay ask-and-point.

**F2. "Paper population": domicile counts in some Moldovan towns doubled while the census found half as many
people (spice 3, confidence high on the data, medium on the cause).**
`ro-population-uat/population_domicile` vs `ro-census-2021-uat/resident_population`, lau.
Municipiul Vaslui (RO_161945): domicile 73,989 (2011) → 134,637 (2021) → 148,926 (2023) → 131k (2026). Census 2021
resident population: 63,035, a ratio of 2.14. Domicile arrivals were ≈ 10,000 a year in 2013–2022 (13,172 in 2022) and
1,043 in 2025. Iași communes show the same: Moșna (RO_98202) 1,852 → 6,232 vs 2,421 resident (2.57), Grajduri
(RO_97241) 3,816 arrivals in 2014 alone, 7,562 vs 3,687 (2.05), Scânteia (RO_98916) 11,283 vs 5,505 (2.05). In
Botoșani, Vârfu Câmpului (RO_39694) went 3,465 → 12,268 (2017 → 2024) and Ripiceni (RO_38731) 2,099 → 5,493.
Only 6 UATs combine domicile growth > 60 % (2011→2025) with domicile/resident > 1.6. Five are in Iași and one is
Vaslui city. All are near the Prut border. This pattern fits registrations by people who live elsewhere (citizenship
or ID-related domiciles are the obvious hypothesis), but the data cannot test the cause.
**Effect on every per-inhabitant indicator:** Vaslui city employees per 1,000 fell from 263.7 (2011) to 123.3 (2023),
while the employee count stayed at ≈ 19k. Own revenue per inhabitant was flat (651 → 819 lei) while own revenue rose
2.5×. Density "doubled" (1,090 → 2,193 /km²). Overall, absent share vs domicile change 2011→2021 shows ρ −0.02 (n = 3,181).
The effect is confined to a few places, so it is an outlier problem, not a trend.

**F3. When population falls, money per inhabitant rises by arithmetic alone. Change vs change flips sign once the
denominator is removed (spice 2, confidence high).** lau, Δlog over 2011→2021 (and 2014→2024 in brackets):

| per-capita Y | ρ(Δpop, ΔY per inh.) | ρ(Δpop, Δ numerator) | within-county negative |
|---|---|---|---|
| own revenue | −0.20 (−0.22) | **+0.12** (+0.16) | 38/41 |
| dwellings per 1,000 | −0.28 (−0.29) | **+0.48** (+0.47) | 36/41 |
| living floor m²/inh | −0.11 (−0.12) | +0.32 (+0.32) | 33/41 |
| firm employees per 1,000 | −0.15 (−0.18) | +0.02 (+0.01) | 35/41 |
| expenditure per inh | −0.18 (−0.20) | 0.00 (0.00) | 33/41 |

Places that lose people do not get richer. Their totals grow less, but per head they look better. Growing suburbs
collect more money and build more homes, yet per head they look worse. The verified site example
`leaving-places-more-homes-per-head` shows the same sign within 37/41 counties.

**F4. EU project money spent through town halls shows no lead and no lag with firm jobs, turnover, population or own
revenue (spice 3, confidence medium-high).** Two-way fixed effects (UAT and year demeaned), lau, winsorised 1/99 %.
X = EU project expenditure per inhabitant in year t. Y = growth in year t+k, k = −3…+3. For firm employees, filers,
INS employees, ONRC registrations and population, every |r| ≤ 0.022 (n ≈ 40–54k place-years). At nuts3 (n ≈ 500–700),
every |r| ≤ 0.11 with no pattern by lag. Cumulative EU spending per inhabitant 2008–2024 vs growth 2008→2025: population
ρ +0.04, firm employees −0.03, turnover −0.04, INS employees +0.02, own revenue −0.03 (n ≈ 3,000–3,170). Partial
(size, own revenue 2008) is within ±0.09. Within counties the sign is a coin flip (15–21 of 41 positive).
Limits: these are only UAT budget EU projects (no private grants, no national/regional operators). Targeting of lagging
places would bias the result negative, yet the result is null, not negative. Mostly infrastructure (water, roads), which
may not show up in firm data within 3 years.

**F5. Own revenue per inhabitant converges strongly. The 2025 jump comes from Bucharest's income-tax share being cut
(spice 2, confidence high).** `ro-local-budget-per-capita/own_revenue_per_capita`.
lau sd(log): 0.68 (2004) → 0.46 (2019) → 0.45 (2024) → 0.38 (2025). p90:p10: 5.4 → 3.0 → 2.3.
Beta 2004→2025: ρ −0.83 (n = 2,997). With 3-year averages at both ends −0.74. With a lagged start −0.69
(regression to the mean explains part of it). Negative within 41/41 counties. nuts3 CV 0.64 → 0.36, beta ρ −0.85.
The excl.-income-tax version stalls after 2019 (sd(log) 0.51 → 0.52), so the recent convergence is income-tax
redistribution. Municipiul București (RO_179132) income-tax shares: 6,185 M lei (2023) → 4,835 (2024) → 4,546 (2025),
while all UATs together went 23.5 → 21.0 → 22.8 bn. Cluj-Napoca 1,018 → 1,083. Top movers (county rank 2004 → 2025):
Giurgiu 39 → 21, Olt 36 → 24, Tulcea 23 → 11 went up; Bacău 16 → 38 and Galați 15 → 37 went down.

**F6. Counties are not converging on GDP per inhabitant. Bucharest pulls away, and since 2019 the poorer counties grow no
faster (spice 2, confidence high).** `ro-gdp-nuts3/gdp_per_inhabitant` 2012–2024.
sd(log) all 42: 0.336 → 0.318 (2019) → 0.336 (2024). CV 0.42 → 0.48. Excluding B+IF: sd(log) 0.270 → 0.266 (flat).
Beta 2012→2019: ρ −0.32 (weak convergence). Beta 2019→2024: ρ +0.13 (none). Bucharest ÷ median county: 3.28 (2012),
3.50 (2019), 3.94 (2024). Top-5 ÷ bottom-5 counties excl. B+IF: 2.42 → 2.50.
GVA per inhabitant 2000–2024 (own ratio GVA lei ÷ Eurostat population): sd(log) 0.284 → 0.336, beta ρ −0.06
(none in 24 years). Excluding B+IF, sd(log) rose 0.23 → 0.27.
Part of Bucharest's 2022 jump is the unflagged census rebase of its population (−5.5 %, section 5).

**F7. The "fastest-growing counties" after 2019 are an energy-price effect (spice 2, confidence high).**
Mehedinți had the top GDP/inh growth 2012→2024 (+234 %; rank 34 → 22) and Gorj went from rank 9 → 5. Their
industry GVA (`ro-gva-nuts3/gva_lei_b_e`): Gorj 5,313 M lei (2021) → 13,381 (2022), 52 % of county GVA. Mehedinți
2,207 → 4,348 (2023). Industry made 44–45 % of their 2019→2024 GVA growth. Elsewhere the drivers were trade (G–I) and,
in Cluj and București, ICT (J). Gorj then has a rising registered unemployment rate (3.27 → 4.38 %, 2023-06 → 2026-06).

**F8. Ilfov has the slowest GDP-per-head growth only because of the denominator (spice 1, confidence high).** Ilfov
GDP grew 4,255 → 10,406 M EUR (2012 → 2024, +145 %), but its Eurostat population went 392k → 584k (+49 %). GDP per
inhabitant grew +65 %, the lowest of 42, and its rank fell 2 → 8. Ilfov is also the outlier for excess deaths (F9).

**F9. Pandemic deaths: the county ranking depends on counts vs rates and on the baseline (spice 2, confidence high).**
`ro-deaths-by-cause-county/deaths_all_causes`, nuts3. National deaths vs the 2015–19 mean: +14.4 % (2020),
+28.3 % (2021), +4.4 % (2022), −6.6 % (2023), −6.3 % (2024), −8.6 % (2025). By cause, deaths above baseline in
2021 were: respiratory +49,530, circulatory +24,901, neoplasms −4,605. Circulatory in 2023 was −18,013, consistent
with "harvesting". Infectious deaths rise every year: +819 → +1,835 (2020 → 2023).
Ilfov's 2021 excess: +41.6 % by count (the highest) but +23.5 % as a rate per domicile inhabitant (4th lowest).
In 2024 it is +5.9 % by count vs −16.2 % by rate. Count vs rate excess: county ρ 0.47–0.53 (2021).
Rate excess: Moldova is lowest every year (Vaslui +2.0 % in 2020, +15.4 % in 2021). The highest are Hunedoara
(+23 %, +40.5 %), Brăila, Constanța and Bistrița-Năsăud. Excess in 2020 vs 2021: ρ +0.64. Excess 2020+21 vs
2022–24: ρ +0.66. So there is no county-level harvesting; the same counties stay high. **Explanation tested:** the
2012–19 trend of each county's death rate correlates ρ +0.46 with the 2020 excess and +0.66 with the 2023–24
"excess". Much of the "excess" ranking is the pre-existing trend. After adjusting for that trend: 2020 vs 2021
ρ 0.60. Trend-adjusted 2021 excess vs census absent-population share is ρ −0.38: places that empty out show smaller
measured excess. Share 65+ (2020) vs rate excess: 2020 ρ +0.04, 2021 ρ +0.32. GDP/inh: ρ +0.19/+0.10. Density:
≈ 0 at county level.
Exploratory screen against all 1,500+ matrix indicators (multiple testing, so hypothesis only): 2020 trend-adjusted
excess goes with employment and activity (census employed share ρ +0.36, minimum-income beneficiaries per 1,000
ρ −0.52, gas network per 1,000 +0.50). So the first wave hit working, connected, colder counties. The verified example
`pandemic-working-counties-first-year` (employees per 1,000 in 2019 vs % change in deaths 2019→2020) gives ρ +0.48.

**F10. Within counties, denser places had larger 2020–21 excess. Age structure does not matter once each place is
compared with itself (spice 1, confidence medium).** lau, `ro-vital-events-uat/deaths` 2020+21 rate vs the place's own
2015–19 rate, UATs with ≥ 40 baseline deaths a year (n = 1,944, median excess +19.2 %). Density 2019 ρ +0.22, partial
+0.21, positive within 37/41 counties. Own revenue/inh ρ +0.13. Share 65+ −0.07 (partial +0.06). Local turnout 2020
ρ −0.14 (partial −0.06). Referendum turnout 2018 (a "conservatism" proxy) −0.09 (partial −0.03). **There is no
vaccination data, and no proxy in the data predicts excess beyond density.**

**F11. Net out-migration is followed by ageing exactly one period later. The lag comes from how the data are dated
(spice 1, confidence high).** Two-way FE, lau, n ≈ 92–105k place-years.
Net domicile migration per 1,000 (year t) vs Δshare 65+: k=0 r −0.12, **k=+1 r −0.32**, k=+2 −0.12.
Vs Δshare 0–14: k=+1 r +0.22. Official permanent emigrants per 1,000 vs Δshare 65+: at most r +0.04 (k=+1).
Official emigration is too small to matter: 11k–55k a year nationally (55k in 2025), while the domicile-vs-usual
residence gap is 2.7 M. Use net domicile migration, not "emigrants".

**F12. The map of ageing has been redrawn since 1992 (spice 2, confidence high).** `ro-ageing-index/ageing_index`
county rank 1992 vs 2026: ρ only +0.31. Becoming old: Hunedoara (30th → 5th oldest), Tulcea 34 → 9, Galați 38 → 16,
Constanța 42 → 22. These are the 1970s–80s industrial-migration counties ageing in place. Becoming younger in rank:
Giurgiu 2 → 23, Ilfov 10 → 42, Sălaj 9 → 36, Bihor 12 → 32. Beta: relative growth is negatively related to the
start (ρ −0.61), yet the spread has grown since 2004 (sd(log) 0.179 → 0.210).

**F13. Jobs diverge between counties but converge between municipalities (spice 2, confidence high).**
`ro-employees-per-capita/employees_per_1000`. County CV: 0.184 (1992) → 0.322 (2020) → 0.311 (2024). Vaslui −48 %,
Galați −39 %, Bacău −39 %, Suceava −38 %; Timiș 0 %, Cluj +2 %, București +23 %. Rank: Hunedoara 3 → 15,
Gorj 4 → 16; Sălaj 34 → 17, Arad 17 → 7. lau sd(log): 0.91 (1992) → 0.71 (2010) → 0.75 (2024). Firms' seat employees
per 1,000 (`mf_employees_per_1000`): lau p90:p10 31.4 (2008) → 12.3 (2024). The example `firm-jobs-spread-out` gives
ρ −0.53, negative within 40/41 counties. The two levels give opposite stories (an aggregation paradox in time).

**F14. Registered unemployment: the spread between counties is widening, and the rises are now in the west, Oltenia
and Brăila (spice 2, confidence medium).** `ro-registered-unemployment/unemployment_rate`, monthly. sd(log) across
counties 0.49 (2020-10) → 0.67 (2026-06). 2023-06 → 2026-06: Brăila +2.57 pp, Covasna +2.25, Mehedinți +1.47, Dolj +1.30,
Hunedoara +1.26, Neamț +1.25. Falls: Vrancea −2.03 (3.85 → 1.82), Buzău −1.67, Bacău −1.04, București 1.00 → 0.42.
Falls that large are more likely registration effects than jobs (section 5).

**F15. Strong correlations are mostly stable. When they change, it is a cohort or a source change, not a new reality
(spice 1, confidence high).** nuts3: 179 ratio indicators with ≥ 11 yearly periods, 14,070 cross-dataset pairs (no
forbidden ones). Corr(ρ latest, ρ 5 years earlier) = 0.83, 10 years earlier = 0.74. Of pairs with |ρ_L| ≥ 0.6
(n = 947): 3.5 % had |ρ| < 0.3 five years earlier, 15.1 % ten years earlier, and 2.3 % flipped sign over 10 years.
For |ρ_L| ≥ 0.4 (n = 2,783): 16 % weak 5y earlier, 27 % weak 10y earlier, 5 % flipped. lau (68 ratio indicators, 2,220
pairs, 2024 vs 2019 vs 2014): corr 0.86 / 0.77. Of |ρ| ≥ 0.5 (n = 42): 7 % less than half as strong in 2019, 17 % in 2014.
The flips are informative. **Five-year age-band shares flip because cohorts move:** share aged 20–24 vs GDP/inh is
+0.52 (2014), −0.74 (2019), −0.46 (2024). The large 1967–89 cohorts pass through each band.
**Spurious pairs flip:** annual precipitation vs presidential turnout +0.36 (2014) → −0.15 (2024).
**Source changes flip:** net residence migration vs residence departures −0.69 (2014) → −0.15 (2024). In 2024, own
revenue share vs capital expenditure share is −0.59, but in 2014 it was −0.04.

**F16. Local spending per inhabitant converged, except where the 2018 break interrupts (spice 1, confidence high).**
`expenditure_per_capita` county CV 0.41 (1999) → 0.24 (2001) → 0.16 (2025). lau sd(log) 0.61 → 0.43. Beta ρ −0.73
(−0.49 with a lagged start), negative within 41/41 counties. The fastest growth was in Giurgiu, Călărași, Olt and
Teleorman (×105–×122 nominal); the slowest in București (×36).

**F17. State pensions: no county convergence in 20 years (spice 1, confidence high).**
`average_pension_state_insurance` CV 0.101 (2005) → 0.117 (2025), beta ρ 0.00, rank ρ 0.86. Gorj, Mehedinți, Argeș and
Vâlcea rose (energy/industry pensions); Maramureș, Suceava, Harghita and Covasna fell back. GDP/inh 2014 vs pension
growth 2014→2025: ρ +0.29 (richer counties' pensions grew faster).

**F18. Vâlcea's death counts jump in a way no other county shows (a data finding; spice 1).** See section 5.

## 3. Proposed site examples

All periods were checked on the extract (`time/verify.py`). n is shown before each example (not part of the JSON).
"yFrom" = Y as % change (ADR-0030). None repeats an existing pair. Check theme minimums when merging.

n = 3,181 lau (2024; 2023 for z):
```json
{"id":"residence-registrations-election-years-3d","theme":"hard-questions","level":"lau",
 "title":{"en":"Do residence registrations jump before local elections?","ro":"Cresc înregistrările de reședință înaintea alegerilor locale?"},
 "question":{"en":"In the 2024 local-election year, did municipalities that registered more new residents with a temporary residence also have a higher local turnout? Depth shows the year before the election.","ro":"În anul alegerilor locale din 2024, au avut localitățile care au înregistrat mai mulți noi locuitori cu reședință temporară și o prezență mai mare la vot? Adâncimea arată anul dinaintea alegerilor."},
 "x":{"ref":{"datasetId":"ro-residence-migration-rates","indicatorId":"residence_arrivals_per_1000"},"period":"2024"},
 "y":{"ref":{"datasetId":"ro-turnout-local","indicatorId":"turnout"},"period":"2024"},
 "z":{"ref":{"datasetId":"ro-residence-migration-rates","indicatorId":"residence_arrivals_per_1000"},"period":"2023"},
 "lookFor":{"en":"Whether the places far right in 2024 were also far out in 2023, and which places sit above 100 % turnout; then switch X to 2022 or 2020.","ro":"Dacă localitățile din extrema dreaptă în 2024 erau la fel de departe și în 2023 și care localități depășesc 100 % prezență; apoi treceți X pe 2022 sau 2020."},
 "caveats":[{"en":"Places, not people: a registration says nothing about who voted or why. Turnout is computed by AEP against lists by domicile, so it can pass 100 %.","ro":"Locuri, nu oameni: o înregistrare nu spune nimic despre cine a votat sau de ce. Prezența este calculată de AEP față de listele după domiciliu, deci poate depăși 100 %."},
            {"en":"Very small communes move a lot with a few dozen registrations.","ro":"Comunele foarte mici se mișcă mult cu câteva zeci de înregistrări."}]}
```
n = 3,181 lau:
```json
{"id":"registers-grew-where-census-missed-people","theme":"hard-questions","level":"lau",
 "title":{"en":"Did the register grow where the census found people missing?","ro":"A crescut registrul acolo unde recensământul n-a găsit oamenii?"},
 "question":{"en":"Did municipalities where the 2021 census found a large share of the registered population absent see their population by domicile grow between 2011 and 2021?","ro":"Au văzut localitățile în care recensământul din 2021 a găsit absentă o parte mare din populația înregistrată o creștere a populației după domiciliu între 2011 și 2021?"},
 "x":{"ref":{"datasetId":"ro-absent-population-share","indicatorId":"absent_population_share"},"period":"2021"},
 "y":{"ref":{"datasetId":"ro-population-uat","indicatorId":"population_domicile"},"period":"2021"},"yFrom":"2011",
 "lookFor":{"en":"Not the overall trend but the top-right corner: which places combine many absent people with a growing register, and in which counties they are. Y is a % change computed by Locatrix.","ro":"Nu tendința generală, ci colțul din dreapta sus: ce localități combină mulți absenți cu un registru în creștere și în ce județe sunt. Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"Population by domicile counts everyone registered at an address, including people living elsewhere or abroad. Every 'per inhabitant' value of these places uses it as its denominator.","ro":"Populația după domiciliu numără pe toți cei înregistrați la o adresă, inclusiv pe cei care locuiesc în altă parte sau în străinătate. Orice valoare „pe locuitor” a acestor localități o folosește ca numitor."}]}
```
n = 3,164 lau:
```json
{"id":"eu-town-halls-then-firm-jobs","theme":"public-money","level":"lau",
 "title":{"en":"EU projects at the town hall, then jobs in local firms?","ro":"Proiecte europene la primărie, apoi locuri de muncă în firmele locale?"},
 "question":{"en":"Did municipalities that put a larger share of their 2016 spending into EU-funded projects see the firms seated there employ more people by 2024?","ro":"Au văzut localitățile care au pus o parte mai mare din cheltuielile din 2016 în proiecte cu fonduri europene firmele cu sediul acolo angajând mai mulți oameni până în 2024?"},
 "x":{"ref":{"datasetId":"ro-local-budget-spending-shares","indicatorId":"eu_projects_expenditure_share"},"period":"2016"},
 "y":{"ref":{"datasetId":"ro-mf-statements","indicatorId":"mf_employees"},"period":"2024"},"yFrom":"2016",
 "lookFor":{"en":"Whether any slope appears at all, and whether it changes if you move X to 2012 or 2019 or use the lag option. Y is a % change computed by Locatrix.","ro":"Dacă apare vreo pantă și dacă ea se schimbă când mutați X pe 2012 sau 2019 ori folosiți opțiunea de decalaj. Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"Only EU projects run through the town hall budget; grants paid straight to firms are not here.","ro":"Doar proiectele europene derulate prin bugetul primăriei; granturile plătite direct firmelor nu sunt aici."},
            {"en":"Employees are counted where the firm has its seat, not where people work.","ro":"Angajații sunt numărați la sediul firmei, nu acolo unde lucrează oamenii."}]}
```
n = 42 nuts3:
```json
{"id":"pandemic-working-counties-first-year","theme":"health","level":"nuts3",
 "title":{"en":"Did the first pandemic year hit the working counties harder?","ro":"A lovit primul an de pandemie mai tare județele cu mai mulți salariați?"},
 "question":{"en":"Did counties with more employees per 1,000 inhabitants in 2019 see deaths rise more from 2019 to 2020?","ro":"Au văzut județele cu mai mulți salariați la 1.000 de locuitori în 2019 o creștere mai mare a deceselor din 2019 în 2020?"},
 "x":{"ref":{"datasetId":"ro-employees-per-capita","indicatorId":"employees_per_1000"},"period":"2019"},
 "y":{"ref":{"datasetId":"ro-deaths-by-cause-county","indicatorId":"deaths_all_causes"},"period":"2020"},"yFrom":"2019",
 "lookFor":{"en":"Whether the line rises, which counties sit far from it, and what happens when you set Y to 2021 (the second wave). Y is a % change computed by Locatrix.","ro":"Dacă linia urcă, ce județe stau departe de ea și ce se întâmplă când puneți Y pe 2021 (al doilea val). Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"A one-year change in deaths also carries each county's own trend from before 2020.","ro":"O schimbare de un an a deceselor poartă și tendința proprie a fiecărui județ de dinainte de 2020."}]}
```
n = 42 nuts3:
```json
{"id":"pandemic-older-counties-second-wave","theme":"health","level":"nuts3",
 "title":{"en":"Did older counties see deaths jump more in 2021?","ro":"Au crescut decesele mai mult în 2021 în județele mai îmbătrânite?"},
 "question":{"en":"Did counties with a larger share aged 65 and over in 2019 see a bigger rise in deaths from 2019 to 2021?","ro":"Au avut județele cu o pondere mai mare a persoanelor de 65 de ani și peste în 2019 o creștere mai mare a deceselor din 2019 în 2021?"},
 "x":{"ref":{"datasetId":"ro-population-age-structure","indicatorId":"share_65_plus"},"period":"2019"},
 "y":{"ref":{"datasetId":"ro-deaths-by-cause-county","indicatorId":"deaths_all_causes"},"period":"2021"},"yFrom":"2019",
 "lookFor":{"en":"Whether older counties stand out at all, and where Ilfov and the Moldovan counties sit. Y is a % change computed by Locatrix.","ro":"Dacă județele mai îmbătrânite ies în evidență și unde se află Ilfov și județele din Moldova. Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"Deaths are counted, not rated: a county whose population grows fast also sees its deaths grow.","ro":"Decesele sunt numărate, nu raportate la populație: un județ a cărui populație crește repede vede și decesele crescând."}]}
```
n = 42 nuts3:
```json
{"id":"pandemic-after-the-waves","theme":"health","level":"nuts3",
 "title":{"en":"After the waves: fewer deaths in older counties?","ro":"După valuri: mai puține decese în județele mai îmbătrânite?"},
 "question":{"en":"From 2021 to 2024, did deaths fall more in counties with a larger share aged 65 and over?","ro":"Din 2021 până în 2024, au scăzut decesele mai mult în județele cu o pondere mai mare a persoanelor de 65 de ani și peste?"},
 "x":{"ref":{"datasetId":"ro-population-age-structure","indicatorId":"share_65_plus"},"period":"2021"},
 "y":{"ref":{"datasetId":"ro-deaths-by-cause-county","indicatorId":"deaths_all_causes"},"period":"2024"},"yFrom":"2021",
 "lookFor":{"en":"The direction of the line and which counties fell least; compare with the 2019 to 2021 view. Y is a % change computed by Locatrix.","ro":"Direcția liniei și ce județe au scăzut cel mai puțin; comparați cu vederea 2019–2021. Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"2021 was the worst pandemic year, so a fall from it is partly a return to normal.","ro":"2021 a fost cel mai greu an al pandemiei, deci o scădere față de el este în parte o revenire la normal."}]}
```
n = 3,181 lau (3D):
```json
{"id":"pandemic-dense-places-deaths-3d","theme":"health","level":"lau",
 "title":{"en":"Pandemic deaths: density or age?","ro":"Decesele din pandemie: densitate sau vârstă?"},
 "question":{"en":"Did denser municipalities see deaths rise more from 2019 to 2021, once you also see how old they were?","ro":"Au crescut decesele mai mult din 2019 în 2021 în localitățile mai dense, dacă vedeți și cât de îmbătrânite erau?"},
 "x":{"ref":{"datasetId":"ro-population-density","indicatorId":"population_density"},"period":"2019"},
 "y":{"ref":{"datasetId":"ro-vital-events-uat","indicatorId":"deaths"},"period":"2021"},"yFrom":"2019",
 "z":{"ref":{"datasetId":"ro-population-age-structure","indicatorId":"share_65_plus"},"period":"2019"},
 "lookFor":{"en":"Use the log axis for density; compare the partial r of density with Z held fixed. Y is a % change computed by Locatrix.","ro":"Folosiți axa logaritmică pentru densitate; comparați r parțial al densității cu Z ținut fix. Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"In small communes a handful of deaths changes the % a lot; look at the big places first.","ro":"În comunele mici câteva decese schimbă mult procentul; priviți întâi localitățile mari."}]}
```
n = 3,181 lau:
```json
{"id":"people-left-places-aged-faster","theme":"people","level":"lau",
 "title":{"en":"Did the places people left age faster?","ro":"Au îmbătrânit mai repede locurile părăsite?"},
 "question":{"en":"Did municipalities with a lower net migration by domicile in 2015 see their share aged 65 and over grow more by 2025?","ro":"Au văzut localitățile cu un sold migratoriu după domiciliu mai mic în 2015 o creștere mai mare a ponderii persoanelor de 65 de ani și peste până în 2025?"},
 "x":{"ref":{"datasetId":"ro-population-change-rates","indicatorId":"net_domicile_migration_per_1000"},"period":"2015"},
 "y":{"ref":{"datasetId":"ro-population-age-structure","indicatorId":"share_65_plus"},"period":"2025"},"yFrom":"2015",
 "lookFor":{"en":"Whether the line falls, and whether the paradox check shows the same sign in most counties. Y is a % change computed by Locatrix.","ro":"Dacă linia coboară și dacă verificarea de paradox arată același semn în majoritatea județelor. Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"One year of migration stands in for a decade; migration of year t shows in the population of 1 January t+1.","ro":"Un an de migrație ține locul unui deceniu; migrația anului t se vede în populația de la 1 ianuarie t+1."}]}
```
n = 42 nuts3:
```json
{"id":"emigration-counties-ageing","theme":"people","level":"nuts3",
 "title":{"en":"Did emigration counties age faster?","ro":"Au îmbătrânit mai repede județele de emigrare?"},
 "question":{"en":"Did counties with more recorded permanent emigrants per 1,000 in 2015 see their ageing index rise more by 2025?","ro":"Au văzut județele cu mai mulți emigranți definitivi înregistrați la 1.000 de locuitori în 2015 o creștere mai mare a indicelui de îmbătrânire până în 2025?"},
 "x":{"ref":{"datasetId":"ro-domicile-migration-rates","indicatorId":"emigrants_per_1000"},"period":"2015"},
 "y":{"ref":{"datasetId":"ro-ageing-index","indicatorId":"ageing_index"},"period":"2025"},"yFrom":"2015",
 "lookFor":{"en":"Whether the line rises and which counties age fast with few recorded emigrants. Y is a % change computed by Locatrix.","ro":"Dacă linia urcă și ce județe îmbătrânesc repede cu puțini emigranți înregistrați. Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"Only emigrants who gave up their domicile are recorded: a small part of those who left.","ro":"Sunt înregistrați doar emigranții care și-au schimbat domiciliul în străinătate: o mică parte din cei plecați."}]}
```
n = 3,163 lau (3D):
```json
{"id":"firm-jobs-spread-out-3d","theme":"economy","level":"lau",
 "title":{"en":"Are firm jobs spreading out?","ro":"Se răspândesc locurile de muncă din firme?"},
 "question":{"en":"Did the number of employees of firms seated in a municipality grow more from 2014 to 2024 where there were fewer of them per 1,000 inhabitants in 2014, whatever the density?","ro":"A crescut numărul angajaților firmelor cu sediul într-o localitate mai mult din 2014 în 2024 acolo unde erau mai puțini la 1.000 de locuitori în 2014, indiferent de densitate?"},
 "x":{"ref":{"datasetId":"ro-mf-statements-ratios","indicatorId":"mf_employees_per_1000"},"period":"2014"},
 "y":{"ref":{"datasetId":"ro-mf-statements","indicatorId":"mf_employees"},"period":"2024"},"yFrom":"2014",
 "z":{"ref":{"datasetId":"ro-population-density","indicatorId":"population_density"},"period":"2014"},
 "lookFor":{"en":"Use log axes; see whether the slope survives with density held fixed and in how many counties it keeps its sign. Y is a % change computed by Locatrix.","ro":"Folosiți axe logaritmice; vedeți dacă panta rezistă cu densitatea ținută fixă și în câte județe își păstrează semnul. Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"Employees are counted at the firm's seat, not where they work; a move of one firm's seat moves the whole count.","ro":"Angajații sunt numărați la sediul firmei, nu unde lucrează; mutarea sediului unei firme mută tot numărul."},
            {"en":"Places that start very low tend to grow faster in % simply because they start low.","ro":"Locurile care pornesc de foarte jos tind să crească mai mult în % doar pentru că pornesc de jos."}]}
```
n = 42 nuts3:
```json
{"id":"energy-years-industry-jump","theme":"economy","level":"nuts3",
 "title":{"en":"Where did industry's value jump in the energy-price years?","ro":"Unde a sărit valoarea industriei în anii prețurilor mari la energie?"},
 "question":{"en":"From 2021 to 2023, did the gross value added of industry grow more in the poorer or in the richer counties?","ro":"Din 2021 până în 2023, a crescut valoarea adăugată brută a industriei mai mult în județele mai sărace sau în cele mai bogate?"},
 "x":{"ref":{"datasetId":"ro-gdp-nuts3","indicatorId":"gdp_per_inhabitant"},"period":"2021"},
 "y":{"ref":{"datasetId":"ro-gva-nuts3","indicatorId":"gva_lei_b_e"},"period":"2023"},"yFrom":"2021",
 "lookFor":{"en":"Ignore the trend line and look at the few counties far above everyone, then check what they produce. Y is a % change computed by Locatrix.","ro":"Ignorați linia de tendință și priviți cele câteva județe aflate mult deasupra celorlalte, apoi verificați ce produc. Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"Value added in lei rises with prices: a price shock looks like growth.","ro":"Valoarea adăugată în lei crește odată cu prețurile: un șoc de preț arată ca o creștere."}]}
```
n = 3,181 lau:
```json
{"id":"leaving-places-more-homes-per-head","theme":"housing-environment","level":"lau",
 "title":{"en":"More homes per head where people leave?","ro":"Mai multe locuințe pe cap de locuitor acolo de unde pleacă oamenii?"},
 "question":{"en":"Did municipalities with a lower net migration by domicile in 2019 see their dwellings per 1,000 inhabitants grow more from 2014 to 2024?","ro":"Au văzut localitățile cu un sold migratoriu după domiciliu mai mic în 2019 o creștere mai mare a locuințelor la 1.000 de locuitori din 2014 în 2024?"},
 "x":{"ref":{"datasetId":"ro-population-change-rates","indicatorId":"net_domicile_migration_per_1000"},"period":"2019"},
 "y":{"ref":{"datasetId":"ro-dwelling-stock-per-capita","indicatorId":"dwellings_stock_per_1000"},"period":"2024"},"yFrom":"2014",
 "lookFor":{"en":"Then switch Y to the dwelling stock itself (not per 1,000) and see whether the slope turns around. Y is a % change computed by Locatrix.","ro":"Apoi treceți Y pe numărul de locuințe (nu la 1.000) și vedeți dacă panta se întoarce. Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"A per-inhabitant value rises when inhabitants leave, even if nothing is built.","ro":"O valoare pe locuitor crește când locuitorii pleacă, chiar dacă nu se construiește nimic."},
            {"en":"The dwelling stock was re-based on the 2021 census, which falls inside this window.","ro":"Fondul de locuințe a fost recalculat pe baza recensământului din 2021, care cade în acest interval."}]}
```
n = 3,181 lau:
```json
{"id":"leaving-places-more-money-per-head","theme":"public-money","level":"lau",
 "title":{"en":"More own money per head where people leave?","ro":"Mai mulți bani proprii pe cap de locuitor acolo de unde pleacă oamenii?"},
 "question":{"en":"Did municipalities with a lower net migration by domicile in 2019 see their own revenue per inhabitant grow more from 2014 to 2024?","ro":"Au văzut localitățile cu un sold migratoriu după domiciliu mai mic în 2019 o creștere mai mare a veniturilor proprii pe locuitor din 2014 în 2024?"},
 "x":{"ref":{"datasetId":"ro-population-change-rates","indicatorId":"net_domicile_migration_per_1000"},"period":"2019"},
 "y":{"ref":{"datasetId":"ro-local-budget-per-capita","indicatorId":"own_revenue_per_capita"},"period":"2024"},"yFrom":"2014",
 "lookFor":{"en":"Compare with Y set to own revenue in lei (not per inhabitant): does the slope keep its direction? Y is a % change computed by Locatrix.","ro":"Comparați cu Y pus pe veniturile proprii în lei (nu pe locuitor): își păstrează panta direcția? Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"Own revenue includes shares of income tax whose rules changed in these years.","ro":"Veniturile proprii includ cote din impozitul pe venit ale căror reguli s-au schimbat în acești ani."}]}
```
n = 42 nuts3:
```json
{"id":"pensions-race-richer-counties","theme":"economy","level":"nuts3",
 "title":{"en":"Do pensions grow faster in richer counties?","ro":"Cresc pensiile mai repede în județele mai bogate?"},
 "question":{"en":"Did the average state pension grow more from 2014 to 2025 in counties with a higher GDP per inhabitant in 2014?","ro":"A crescut pensia medie de asigurări sociale de stat mai mult din 2014 în 2025 în județele cu un PIB pe locuitor mai mare în 2014?"},
 "x":{"ref":{"datasetId":"ro-gdp-nuts3","indicatorId":"gdp_per_inhabitant"},"period":"2014"},
 "y":{"ref":{"datasetId":"ro-average-pension-county","indicatorId":"average_pension_state_insurance"},"period":"2025"},"yFrom":"2014",
 "lookFor":{"en":"Whether the line rises and which mining or energy counties sit above it. Y is a % change computed by Locatrix.","ro":"Dacă linia urcă și ce județe miniere sau energetice stau deasupra ei. Y este o schimbare în % calculată de Locatrix."},
 "caveats":[{"en":"An average pension follows who retires there (past careers), not today's local economy.","ro":"O pensie medie urmează cine se pensionează acolo (cariere trecute), nu economia locală de azi."}]}
```
Measured (for the reviewer, not for the site): residence 2024 ρ +0.59 (within 40/41, partial on 2023 +0.57).
Registers ρ −0.02 (the story is the outliers). EU ρ −0.02 (18/41). Working counties +0.48. Older 2021 −0.10.
After waves −0.40. Dense 3D +0.05 (26/41; counts are noisy, so the lau rate version of F10 is the better reading).
People-left −0.15 (5/41 positive). Emigration-ageing +0.24. Firm jobs −0.53 (1/41 positive). Energy −0.06 (outliers
Gorj, Mehedinți). Homes −0.17 (4/41). Money −0.12 (15/41). Pensions +0.29.

## 4. What a general "what does the data show" mechanism needs to get the time story right

1. **Change on both axes, not just Y (`xFrom`).** Today only `yFrom` exists, so "change vs change" questions
   (the core of time analysis) cannot be posed. Examples have to use a proxy (one year of net migration) for "population
   change". Add `xFrom`, and a matching period-window picker that defaults to the same window for both axes.
2. **Denominator decomposition whenever a per-capita value changes.** Δlog(N/pop) = Δlog N − Δlog pop. When Y is
   per inhabitant and X involves population, automatically show ρ with the numerator too. Case: own revenue per
   inhabitant vs Δpop ρ −0.20, but the amount vs Δpop ρ +0.12. Dwellings −0.28 vs +0.48 (F3). Warn when the denominator moves
   more than the numerator (Vaslui city: employees/1,000 halved with a flat employee count, F2).
3. **Denominator integrity check.** Flag places whose domicile population departs from another population source
   (census 2021 resident; Eurostat usual residence) by more than ×1.5, or grows more than 60 % in 10 years. Offer
   "per resident (census 2021)" as an alternative denominator. Case F2: 6 UATs, with ratios up to 2.57.
4. **Use log change or relative-to-national change for money.** Nominal lei grew ×5–×122 (expenditure 1999→2025).
   A % change of money is mostly inflation. Offer "index vs national = 100 each year". It also removes common shocks
   (2020, 2022). Beta on log change is safe against common inflation; % change in levels is not.
5. **Align stocks and flows automatically.** Population and age structure are dated 1 January, flows by calendar
   year. The effect of migration in year t on age shares appears at k = +1 (r −0.32 vs −0.12 at k = 0, F11). The lag
   option should know each dataset's period kind (stock-at-date, flow-year, school year, month, quarter, census, window)
   and propose the matching period. Mixed kinds (monthly unemployment vs yearly GDP) need an explicit choice (annual mean
   or December).
6. **Show break flags inside the change window, including census rebasing.** Warn when [from, to] contains a `b`,
   `census_rebased`, `caen_rev3`, `definition_changed` or `reference_date_changed` period (dwellings 2021, GDP 2012,
   CAEN 2025). Also run a **break detector for unflagged breaks**: a jump in the cross-sectional sd(log) or in the national
   sum that reverts. Case: expenditure per inhabitant sd(log) 0.37 → 0.74 → 0.77 → 0.42 (2017 → 2020). Transfers p90:p10
   2.3 → 5.7 (2018). Eurostat population București −5.5 % in 2022.
7. **Stability strip: ρ for the same pair across all common years.** In our scan a strong latest correlation is
   rarely new: |ρ_L| ≥ 0.6 had |ρ| < 0.3 five years earlier in 3.5 % of pairs, and ten years earlier in 15 %. A strip
   makes the exceptions visible, and they matter. Age-band cohorts flip sign (20–24 vs GDP +0.52 → −0.74).
   Spurious pairs flip (precipitation vs turnout +0.36 → −0.15). Source changes appear (residence-migration pairs).
   Rule: if the sign changed in the last 10 years, or |ρ| moved by > 0.3, say so and point at the year.
8. **Event-year baseline transform.** For one-off events (pandemic, energy prices, elections), offer "vs mean of the k
   years before" and "vs the place's own pre-trend". Default to rates, not counts. Case F9: Ilfov is first by count and
   4th lowest by rate. The pre-trend explains ρ +0.66 of the post-2022 "excess" ranking.
9. **Placebo years.** For an event-year link, show the same computation in non-event years. Case F1: the residence
   excess vs turnout gives partial +0.56 in 2020 but −0.07 in 2018 and −0.04 in 2022. This is the single most
   convincing check in this report and is cheap to automate.
10. **Lead–lag only with place and year fixed effects.** A raw cross-sectional lag correlates persistent levels, not
    timing. Panel lags (demean by place and year, then correlate X_t with ΔY_{t+k}) gave all |r| ≤ 0.02 for EU money
    (F4). That is a solid null, and raw lags would have shown spurious structure. Winsorise first.
11. **Catch-up needs regression-to-the-mean guards and a sigma companion.** Beta ρ shrinks with 3-year averages or a
    lagged start (own revenue −0.83 → −0.74 → −0.69; expenditure −0.73 → −0.49). Always show sigma (sd of logs over time)
    next to beta: GDP beta 2012→2019 −0.32 had no sigma convergence.
12. **"With and without the capital" toggle for spread.** GDP CV 0.42 → 0.48 with B+IF, flat without. One place
    decides the story.
13. **Level-of-aggregation warning in time.** The same indicator diverges between counties and converges between
    municipalities (employees per 1,000, F13). Show both levels when both exist.
14. **Small-count noise for change rates.** At lau, % change of counts (deaths, firms) needs a minimum base
    (≥ 40 deaths/year halved the noise in F10) or a pooled multi-year base. Otherwise tiny communes dominate the cloud.
15. **Moving cohorts.** For age-band shares, offer "the same cohort 10 years later" (20–24 in 2014 → 30–34 in 2024)
    instead of the same band.

## 5. Data problems worth reporting

- **Vâlcea (RO415) deaths:** 4,128 (2015) → 3,496 (2018) → 3,001 (2023) → 3,301 (2024) → **4,661 (2025, +41 %)**.
  Circulatory 1,850 → 2,766 and "other causes" 34 → 133 (2024 → 2025). This is the same in `ro-deaths-by-cause-county` and
  `ro-vital-events-uat`. Every other county fell in 2025 (national −8.6 % vs 2015–19). It is likely a registration or
  attribution defect at the source.
- **Eurostat population rebase not flagged:** `ro-population-change-nuts3/population` 2021 → 2022 București
  1,824k → 1,723k (−5.5 %), Ilfov 504k → 545k (+8.1 %). The only `b` flags are on 2011–2012. This feeds GDP per inhabitant
  (București +25 % in 2022) and every Eurostat rate.
- **Paper population in `ro-population-uat/population_domicile`:** RO_161945 Vaslui city 148,926 (2023) vs census
  63,035; RO_98202 Moșna 6,232 vs 2,421; RO_97241 Grajduri 7,562 vs 3,687; RO_98916 Scânteia 11,283 vs 5,505;
  RO_39694 Vârfu Câmpului 3,465 (2017) → 12,268 (2024); RO_38731 Ripiceni 2,099 (2015) → 5,493 (2023). Not an error of
  the publisher, but every per-inhabitant indicator and the density of these places inherit it. Worth a trait note.
- **2018 local-budget break (unflagged):** lau `transfers_per_capita` p90:p10 2.3 (2017) → 5.7 (2018).
  `expenditure_per_capita` sd(log) 0.37 → 0.74 (2018) and 0.77 (2019), then back to 0.42 (2020). There is also a spike to
  0.49 in 2008 and a nationwide drop in revenue 51.5 → 43.9 bn lei in 2018. The cause is probably a classification
  change in transfers (the 2018 income-tax/VAT reshuffle), and the source should be checked.
- **Income-tax shares of București** fell 6,185 → 4,546 M lei (2023 → 2025) while the national total did not. This is
  real policy, but it creates a 2025 step in every own-revenue spread measure.
- **UAT boundary changes 2001 → 2011:** 2,951 UATs with data in 2001 vs 3,181. Falls like Malnaș (RO_64504) −76 % are
  splits, not emigration. Change views that cross the 2002–2008 commune splits need a boundary flag.
- **Registered unemployment drops:** București 1.00 % → 0.42 % and Vrancea 3.85 % → 1.82 % (2023-06 → 2026-06). Changes
  this fast are more likely deregistration than jobs.
- **Official emigration undercount:** permanent emigrants 11k–55k a year nationally, against a domicile-minus-usual-
  residence gap of 2.71 M (2025). A caveat is needed wherever "emigrants" is used as an explanatory variable.
- **Turnout > 100 %** (local 2020: 44 UATs, 2024: 25) coincides with election-year residence spikes (F1). This is
  probably mechanical (residence voters against domicile lists), not an error.
- **MF CAEN 2025** is Rev.3 (`caen_rev3`), so 2024 → 2025 changes by section are not comparable. Excluded from my scans.

## Summary (10 lines)
1. Residence (flotant) registrations jump in every local-election year (2016/2020/2024 +21–46 % vs neighbouring years). Local turnout follows them: partial ρ +0.56, 41/41 counties, placebo years ≈ 0. In Bara (Timiș) it was ~970 per 1,000 and turnout 205 %.
2. Paper population: Vaslui city's domicile count doubled (74k → 149k) against 63k census residents, and Iași border communes show the same. Every per-capita value there halves.
3. Change vs change flips sign through the denominator: shrinking places look richer and better housed per head (ρ −0.20, −0.28), but their totals grow less (+0.12, +0.48).
4. 17 years of EU project money through town halls show no lead or lag with firm jobs, turnover, population or own revenue (|r| ≤ 0.02, panel FE, n ≈ 50k).
5. Own revenue per inhabitant converges hard (lau p90:p10 5.4 → 2.3). The 2025 step is București's income-tax share cut (−26 % since 2023).
6. There is no GDP convergence between counties excluding București/Ilfov. București ÷ median county 3.28 → 3.94, and since 2019 the poorer counties do not grow faster. The "fastest growth" (Gorj, Mehedinți) is the 2022 energy-price shock.
7. Pandemic: +14 % and +28 % deaths (2020, 2021), then −6 to −9 % a year. County rankings flip between counts and rates (Ilfov first by count, 4th lowest by rate). Pre-trends explain much of the "excess". Within counties, denser places were hit harder (37/41).
8. The ageing map was redrawn (rank ρ 1992 → 2026 only 0.31): old industrial counties (Hunedoara, Tulcea, Galați) now age fastest. Migration shows in the age structure exactly one period later (stock/flow dating).
9. Strong correlations rarely appear from nothing (3.5 % weak 5 years earlier, 15 % 10 years earlier). The flips that do occur are cohort, spurious or source-change effects, so a "ρ over years" strip is the cheapest honesty check.
10. Unflagged breaks: Eurostat 2022 population rebase, the 2018 local-budget break, Vâlcea deaths 2025 +41 %, UAT splits 2001 → 2011. The mechanism needs xFrom, denominator decomposition, break-in-window warnings, placebo years and panel-FE lags.
