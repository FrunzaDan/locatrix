# profile: the nature of all the data (2,156 indicators, nuts3 and lau)

## 1. Nature of the data

Genuine two-source pairs (rate vs rate), r/rho, n:

| pair | level | n | r | rho | median gap and notes |
|---|---|---|---|---|---|
| ins enterprises per 1,000 (2024) vs onrc firms operating per 1,000 (2026) | nuts3 | 42 | 0.972 | 0.929 | ONRC is 2.55x INS (median); Bucharest 63.8 vs 168.9, Ilfov 77.0 vs 166.4, Cluj 59.1 vs 129.9; Mehedinți 17.3 vs 56.6 |
| natural change per 1,000 Eurostat (2024) vs INS-by-domicile (2024) | nuts3 | 42 | 0.965 | 0.947 | systematically +1.19; Vaslui -7.0 vs -3.1, Mehedinți -9.2 vs -6.1, Galați -6.8 vs -4.6 (denominator: Eurostat residents vs INS domicile) |
| pensioners share vs share 65+ (both census 2021) | nuts3 / lau | 42 / 3,179 | 0.926 / 0.933 | 0.890 / 0.923 | median -3.1 to -3.7 pt (fewer 65+ than pensioners); Hunedoara 30.1 vs 22.7, Gorj 24.4 vs 18.7; lau Rovinari 13.4 vs 6.8, Ceru-Băcăinți 18.9 vs 35.2 |
| share 65+ census (2021) vs INS domicile (2021) | lau | 3,179 | 0.953 | 0.949 | Șărmășag 41.4 vs 15.5 (census: 53 children 0-14 and 1,975 aged 65+ of 4,772 residents = institutional population effect) |
| apia blocks share (2025) vs arable_land_share (2014) | lau | 3,181 | 0.912 | 0.914 | Sulina 60.3 vs 0.0, Sinaia 20.3 vs 0.0, Mioarele 78.8 vs 0.4 |
| mf_employees_per_1000 vs employees_per_1000 (2024/2025) | lau | 3,181 | 0.772 | 0.733 | seat effect: Mădârjac 0.6 vs 54.3, Boghești 0.8 vs 52.1 |

## 2. Findings (about the data itself)

1. **Count indicators are mostly size.**
2. **Two latent axes explain 41 % of all county rate variation.**
3. **Bucharest and Ilfov are the answer to "who is extreme".**
4. **A single place rarely drives a county rate-rate correlation (Spearman) but often drives Pearson.**
5. **The link finder's output already survived the size/wealth/within-county tests; only the unfiltered space shows the problem.**
6. **Series breaks are common and budget-driven.**
7. **Counts of firms differ 2.6x depending on source.**
8. **Pensioners are not "the old".**
9. **Eurostat and INS natural change disagree by 1.2 per 1,000 on average**
10. **Absent population (emigrants) goes with low turnout, and survives every control.**
14. **Census and the register disagree most in tiny places and institutions**

## 4. What a general "what does the data show" mechanism must detect (rules with measured thresholds)

Run these checks on any chosen pair (and on any single indicator), in this order, and print a verdict line plus a "what to look at" line.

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
