# Change over time — research report (`time`)

## 2. Findings (best first)

- **F1. Temporary-residence registrations jump in every local-election year, and turnout is highest where they jump (spice 3, confidence high).**
- **F2. "Paper population": domicile counts in some Moldovan towns doubled while the census found half as many people (spice 3, confidence high on the data, medium on the cause).**
- **F3. When population falls, money per inhabitant rises by arithmetic alone. Change vs change flips sign once the denominator is removed (spice 2, confidence high).**
- **F4. EU project money spent through town halls shows no lead and no lag with firm jobs, turnover, population or own revenue (spice 3, confidence medium-high).**
- **F5. Own revenue per inhabitant converges strongly. The 2025 jump comes from Bucharest's income-tax share being cut (spice 2, confidence high).**
- **F6. Counties are not converging on GDP per inhabitant. Bucharest pulls away, and since 2019 the poorer counties grow no faster (spice 2, confidence high).**
- **F9. Pandemic deaths: the county ranking depends on counts vs rates and on the baseline (spice 2, confidence high).**
- **F10. Within counties, denser places had larger 2020–21 excess. Age structure does not matter once each place is compared with itself (spice 1, confidence medium).**
- **F11. Net out-migration is followed by ageing exactly one period later. The lag comes from how the data are dated (spice 1, confidence high).**
- **F13. Jobs diverge between counties but converge between municipalities (spice 2, confidence high).**
- **F15. Strong correlations are mostly stable. When they change, it is a cohort or a source change, not a new reality (spice 1, confidence high).**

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
