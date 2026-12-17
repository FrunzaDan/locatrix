# people: demographics, labour, housing, society (and how they relate to the rest)

## 2. Findings (best first)

- **F1. The ageing frontier crossed from the village into the city (spice 3, confidence high).**
- **F2. "Absent population" is a register-of-cities artefact, and it eats the other rates (spice 2, confidence high).**
- **F3. Housing stock grows regardless of people; there is no "remittance building boom" in the data (spice 2, confidence high).**
- **F4. Fertility follows community, not money or place type (spice 3 as identity x non-justice, confidence medium-high; ask-and-point only).**
- **F5. Cities shrank; their rim communes grew (spice 2, confidence medium: domicile basis, partly inflated).**
- **F6. Youth retention: towns do not hold their young better than villages (spice 2, confidence medium).**
- **F7. Roma share and employment: a Simpson pattern (spice 2, confidence high on the pattern).**
- **F8. Natural decrease and "money": it is all age structure (spice 1, confidence high).**
- **F9. County development has one axis and it is farming (spice 1, confidence high).**
- **F10. A bulge of non-EU-born residents in Moldova-border communes coincides with domicile-population explosions (spice 3, confidence medium for the link, high for the data issue).**
- **F11. Returnees' map: born-in-EU share tracks cumulated emigration, Pentecostal communities and Roma-majority villages, not wealth (spice 2, confidence medium).**
- **F12. Empty homes: household size and ageing, not emigration or holidays (spice 1, confidence high).**
- **F13. Wealth does not set fertility or ageing in villages; it matters for jobs and firms (spice 1, confidence high).**
- **F14. County TFR is higher where there are fewer homes per person (spice 1, confidence medium).**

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
