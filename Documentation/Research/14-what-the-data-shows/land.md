# land: climate, environment, hazards, land, infrastructure, transport, tourism, heritage

lau n = 3,181 UATs unless stated; county n = 42. "within" = Spearman on county-demeaned ranks, "a/b" = counties (>= 8 UATs)
with a positive within-county rho. Nothing justice-sensitive was touched.

## 1. Nature of the data

- **Climate (ANM 1 km grid)**: a single year's precipitation correlates only 0.53 with the 30-year mean (weather, not
  climate). The daily grid and observation window change by year, so trust the spatial pattern, not the absolute trend.
- **APIA keys are hectares declared, not subsidy paid.** Hectares per inhabitant is essentially farmland per head.
- **Earthquakes are epicentres, not exposure** (93 % of UATs zero; Bucharest = 0), so "do people build in quake zones"
  cannot be answered.
- **Infrastructure**: a missing UAT means "not reported", most likely "no network", so presence is informative.
- **Tourism**: any per-capita tourism ratio is a resort detector; ~40 of the ~60 SITUR keys are redundant sub-types.
- Vehicle registrations are by registration county, a wealth proxy (cars per 1000 ~ GDP rho 0.86), not a mobility measure.

## 2. Findings (best first)

**F1. apia ha per head x Saligny per head is pure small-place arithmetic** (spice 3, conf high). rho 0.46, but shuffling the
two numerators gives a null of 0.49. Same for gas km per 1000 (0.36 vs 0.51). **Existing example
"pndl-and-saligny-same-places"**: observed rho 0.44 vs null 0.48, explained by the shared denominator.

**F2. Saligny grants are near-flat per UAT: total lei scales with population^0.29** (spice 3, conf high). Money does not
follow need: communes without a sewer record get the same total as those with.

**F3. Distance to a hospital is the strongest geographic correlate of jobs and new building and it survives every control**
(spice 2, conf high). ~ employed_share rho -0.32, only 1/41 counties positive; density removes about a quarter, own revenue
nothing: remoteness, not wealth.

**F4. Climate is a stand-in for county; inside a county the warm lowlands are younger, not older (Simpson)** (spice 3, conf
high). hot_days x ageing +0.12 across, **-0.18 within, only 11/41 counties positive**. A county dummy alone explains more
(employed 0.31, ageing 0.34, firms 0.38) than density + climate + land.

**F5. Tourism beds follow the mountains and avoid farmland far better than any social variable** (spice 2, conf high).
Beds per 1000 ~ arable share rho -0.50; the 8 strongest of 576 geography x outcome pairs are all beds.

**F6. Heritage does not pull tourists** (spice 2, conf medium). Beds ~ RAN sites rho 0.04, ~ monuments +0.19.

**F7. Heat is climbing fastest exactly on the farmland plains** (spice 2, conf medium-high). Change in hot days ~ arable
share +0.66.

**F8. Protected areas are unrelated to poverty, income, emigration or EU money** (spice 2, conf high). All |rho| <= 0.07.

**F9. Network presence follows jobs and size, not climate or wealth** (spice 2, conf high). Gas used per household is
uncorrelated with cold (rho +0.03).

**F10. Flood and quake maps show no sign of being obeyed or ignored** (spice 1, conf high; null).

**F11. Rail is a jobs-and-size feature and a "locals-only" marker** (spice 1, conf medium-high). has_rail ~ born_here -0.21
(**2/41 positive**).

**F12. Farm "concentration" proxy** (spice 2, conf low-medium). Declared hectares per registered agricultural firm sits with
fewer jobs (within 2/41 positive). Caveat: farmland held by firms seated elsewhere inflates the ratio.

**F13. County fertility and heat** (spice 2, conf medium). hot_days ~ TFR rho -0.47 (n 42); a third of it is the
Hungarian-majority counties. At n = 42 chance |rho| >= 0.3 is 5.8 %, so treat single county correlations as leads.

**F14. "Which county?" should be a standing control** (spice 1, conf high): section 4.

**F15. Two registers of beds agree almost perfectly (r 0.99)** (spice 0-1).

**F16. Within a county, the hot lowlands have fewer natives** (spice 1, conf medium).

**F17. Climate does nothing to emigration inside counties** (spice 0, conf medium).

Rejected / null: hot_days or frost_days ~ own revenue, unemployed, births, new homes; land use ~ births; earthquakes (any);
flood vs money; protected vs money; motorway vs births/emigrants.

## 3. Proposed site examples

## 4. What a general "what does the data show" mechanism needs (from this area)

1. **Shared-denominator null (permutation of numerators)**. Case: apia ha per head x Saligny per head rho 0.46, null from shuffled
   numerators 0.49 (F1); gas km per 1000 x Saligny per head 0.36 vs 0.51; "PNDL x Saligny same places" 0.44 vs 0.48. Counter-case
   where the same test passes: beds per 1000 x food units per 1000 0.70 vs 0.01. Show observed rho beside the null band when both
   axes are ratios with the same denominator; offer "show totals instead (log, partial on log population)". This is the single
   most valuable check: it reversed three of my conclusions.
2. **Between-county vs within-county (Simpson)**. Case: hot_days x ageing +0.12 across, -0.18 within; hot_days x deaths +0.22 vs
   -0.06. Always show the pooled rho, the county-demeaned rho and "n of k counties agree in sign". Highlight when the sign flips.
3. **Variance decomposition by county**: R2 of county dummies alone (employed 0.31, ageing 0.34, firms 0.38, own revenue 0.27)
   against density (0.02-0.30), climate (+0.05-0.10). Add as a standing control, with partial rho on county dummies.
4. **Ratio vs total and log**. Per-head ratios blow up in 100-500 inhabitant places (Brebu Nou 47,641 lei/head). Offer log axes by
   default for skew > 5, rank (Spearman) next to Pearson (r vs rho gap > 0.2 flags tails: apia_decl x beds r -0.13 rho -0.45;
   beds x ownrev r 0.23 rho 0.28; agri turnover per ha r -0.03 vs rho 0.26).
5. **Zero-inflation**: 31-99 % zeros (protected, flood, rail, ski, road programme, earthquakes, EV stations). Show the share of
   zeros per axis, split "present vs absent" from "how much when present", and refuse a line when one axis is >90 % zeros.
6. **Weather vs climate and time**. One-year precipitation 0.53 with the 30-year mean; use normals. A "stability strip"
   (the correlation by year) is more informative than a single coefficient.
7. **Proxy honesty labels**: epicentre != exposure; declared hectares != payment; seat != activity; domicile includes emigrants;
   straight-line distance.
8. **Scale (MAUP) warning**: same pair at county vs UAT (protected x beds +0.66 vs +0.24; arable x beds -0.69 vs -0.50). When a
   county scatter is shown, give the UAT rho if available.
9. **Multiple testing**: at n = 42, chance |rho| >= 0.3 is 5.8 %, >= 0.4 is 1.0 %; at n = 3,000 significance is meaningless
   (|rho| 0.05 is significant), use effect size and the within-county test instead.
10. **Dependent explanation test ("what explains it better")**: rank-R2 for density alone / + geography / + county, with the
    increment.
11. **Outlier / error screen** with named places (Pișchia 4,125 %, Lupac 3,025 %) before computing r; drop-top-k influence.
12. **Level of a control**: say which control did the work (hospital distance x employment: density removes about a quarter,
    own revenue nothing).

## 5. Data problems

- `cadastre-uat/cadastre_registered_area_share@2024-02`: 213 UATs above 100 %; Pișchia RO_158181 = 4,124.6 %. Existing example
  `hard-land-registration-and-eu-projects` uses this share; ranks survive but r and any line do not.
- `water-sewer-network-ratios/sewer_to_water_network_pct@2025`: 301 UATs > 100 %; Lupac RO_53167 3,025, Dărmănești RO_147937 1,700,
  Bălăușeri RO_115637 1,000. (sewer km larger than water km: a typing error or a different perimeter.)
- `earthquakes-uat`: epicentres only; 2025 holds 6 events in 5 UATs; use the 1973-2025 sum or not at all.
- Climate grid: observation window and grid dimensions change between years (ANM README); trend per UAT is usable for ranking,
  not for absolute warming.
- Cars are by registration county and track GDP (rho 0.86): not a mobility measure.
