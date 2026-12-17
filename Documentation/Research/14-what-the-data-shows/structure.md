# structure — the hidden dimensions of Romanian places (multivariate, cross-cutting)

## 1. Nature of the data (seen as a whole)

**Components found** (rotated, neutral variant; names from the top loadings; scores are standardised):

nuts3 (eigenvalues 51.4, 29.8, 22.2, 12.7, 10.4, 9.3 = 23.4 / 13.5 / 10.1 / 5.8 / 4.7 / 4.2 % of 220; parallel
analysis keeps 6; rotated total 61.8 %):

| RC | share | name | top + loadings | top − loadings | highest / lowest counties |
|---|---|---|---|---|---|
| 1 | 22.1 % | **Development** (jobs, firms, money) | employees /1,000 +.93, GDP/inh +.92, own revenue/inh +.91, firms /1,000 +.88, doctors /1,000 +.87, cars /1,000 +.86 | unemployed share −.86, homemakers −.80, agriculture employment share −.79, born-here share −.76 | Timiș +2.0, Cluj +1.9, București +1.8, Sibiu +1.5 / Vaslui −2.0, Botoșani −1.6, Vrancea −1.3, Bacău −1.3 |
| 2 | 12.4 % | **Age** | ageing index +.92, median age +.91, pensioners +.86, deaths /1,000 +.74 | share 0–14 −.91, pupils share −.88, natural change −.87, births −.83 | Vâlcea +1.8, Hunedoara +1.7, Teleorman +1.6, Olt +1.6 / Suceava −1.7, Bistrița-Năsăud −1.7, Iași −1.5, Ilfov −1.4 |
| 3 | 8.6 % | **Dispersed and transfer-fed** | transfers /inh +.83, subsidies /inh +.82, Saligny /inh +.64, PNDL II /inh +.62, old cars +.60 | density −.76, pupils per teacher −.67, hybrid cars −.67, own-revenue share −.60, exam average −.53 | Caraș-Severin +2.0, Sălaj +1.7, Mehedinți +1.6, Tulcea +1.5 / Prahova −1.7, București −1.7, Brașov −1.6 |
| 4 | 8.4 % | **Plain vs mountain** | tmin +.86, deep flood zone +.80, hot days +.77, APIA blocks +.73 | frost days −.82, forest share −.82, precipitation −.76 | Tulcea +2.1, Ialomița +2.0, Călărași +1.9, Constanța +1.8 / Harghita −1.9, Vâlcea −1.5, Maramureș −1.2 |
| 5 | 5.7 % | **Emigration / people away** | absent population share +.85, emigrants /1,000 +.74, born abroad +.65, immigrants +.62 | net domicile migration −.60, fuel stations /10k −.54 | Galați +2.1, Iași +1.8, Vaslui +1.5, Caraș-Severin +1.4 / Giurgiu −2.3, Dâmbovița −1.5, Călărași −1.3 |
| 6 | 4.5 % | (mixed: dependency ratios, farmer pensions, fertility) | — | — | Mureș +2.5 / Ilfov −3.0 (unstable, see below) |

lau (eigenvalues 29.0, 19.7, 14.2, 8.8, 5.6, 4.8, 4.2, 4.0 = 14.6 / 10.0 / 7.2 / 4.5 / 2.8 % …; parallel-analysis
threshold ≈ 1.5 so ≥ 12 components are "real"; 8 kept; rotated total 45.6 %):

| RC | share | name | top loadings | highest / lowest UATs |
|---|---|---|---|---|
| 1 | 12.4 % | **Business base** | MF filers /1,000 +.89, MF employees /1,000 +.87, ONRC companies /1,000 +.86, income-tax shares /1,000 +.76; − income-tax equalisation, homemakers, pharmacy distance | Biharia, Ciugud, Borș, Afumați, Ghiroda, Jucu (industrial suburbs) / Moșna, Bogdana, Gherghești, Icușești (Iași–Vaslui–Neamț communes) |
| 2 | 7.7 % | **Land per inhabitant (sparse)** | agricultural land /1,000 +.87, APIA declared /1,000 +.84; − density −.84, inhabited-area share −.57 | Secaș, Vărădia, Beidaud / Poiana Câmpina, Moreni, Plopeni, Bălan |
| 3 | 7.1 % | **Plain vs mountain** | arable share +.90, dry spell +.81, tmin +.80; − precipitation −.83, forest −.81, heating degree days −.81 | Ștefan Vodă, Săveni, Scânteia / Măguri-Răcătău, Arieșeni, Poiana Vadului |
| 4 | 6.9 % | **Age** | ageing index +.93, 65+ +.87, pensioners +.86, dwellings /1,000 +.68; − share 0–14 −.90, natural change −.82 | Pesceana, Scundu, Mădulari (Vâlcea) / Crizbav, Măieruș (Brașov), Vâlcele (Covasna) |
| 5 | 3.1 % | **Transfer dependence** | transfers /inh +.87, subsidies /inh +.87, expenditure /inh +.82, capital spend +.69; − own-revenue share −.74 | Vârșolț, Fildu de Jos, Agrij (Sălaj), Osica de Jos / Vlădești, Dămuc, Padina |
| 6 | 2.9 % | **Service centre vs commuter belt** | pupils per child 5–19 +.70, pupils /1,000 +.65, mid-level medical staff +.42; − domicile arrivals −.40 | Gheorgheni, Miercurea Ciuc, Târgu Secuiesc / Chinteni, Groși, Bârnova, Paleu |
| 7 | 2.8 % | **Heat (south) vs emigration (north-east)** | heat-wave length +.64; − born in EU −.56, absent share −.52, emigrants −.41 | Găiseni, Crevedia Mare (Giurgiu) / Păltiniș, Mihălășeni (Botoșani) |
| 8 | 2.7 % | **Rooted vs in-migrant** | born here +.72; − born in another county −.66, own revenue −.43 | Izbiceni, Matca / Ocna de Fier, Ciudanovița |

**Stability (nuts3).** Jackknife: dropping București changes every component's loadings by little (Tucker congruence
0.98–1.00); dropping București + Ilfov 0.98–0.99 for RC1–5 and 0.81 for RC6; leave-one-county-out minimum congruence
RC1 0.99, RC2 0.99, RC3 0.98, RC4 0.98, RC5 0.97, RC6 0.88. RC1–RC5 are solid; RC6 is not a reliable axis.

## 2. Findings (best first)

- **F1. Romania's counties differ along five stable axes, and the site's two controls cover only one of them.**
- **F2. Size + wealth leave most of the structure in place; adding age is the single biggest gain.**
- **F3. Many links the site's link finder reports are "two faces of one axis".**
- **F4. Turnout is mostly "who is on the rolls but abroad", and the effect has grown election after election.**
- **F5. Two county death rates differ only by their denominator, and the gap is emigration.**
- **F6. At lau, "own revenue per inhabitant" (the wealth control) is rank-negatively related to the size control, with a Simpson pattern.**
- **F7. The "Hungarian / Transylvanian" difference is part of Development at county level, and its own axis only at UAT level.**
- **F8. Per-capita state money is driven by headcount, not density — the site's "size" is the wrong size for it.**
- **F9. Rooted places are poorer places.**
- **F10. Counties that draw people from elsewhere host more loss-making firms.**
- **F11. Age is independent of wealth among counties.**
- **F12. Farm counties pay smaller pensions — mostly because they are poorer.**
- **F13. Suburbs that receive newcomers send fewer children to school locally.**
- **F14. What the structure does NOT explain (genuinely independent stories).**
- **F15. Pairs that stay strong beyond all structure are mostly the same concept measured twice.**
- **F16. Controlling for latent components can manufacture reversals.**

## 4. What a general "what does the data show" mechanism needs (from this analysis)

**4.1 Controls: size, wealth, AGE — and the right "size".** Concrete proposal for the default control set:
`size` + `wealth` + `age` (ageing index; available nuts3 + lau 2021–2026), with optional `emigration` (absent
population share 2021 / emigrants per 1,000) and `terrain/climate` (tmin_mean) as one-click extras. Evidence: F2
(median R² 0.24 → 0.34 at nuts3; lau link pairs vanishing 6 → 15), F11 (age independent of wealth, ρ 0.18).
Pick `size` by the kind of y: **population headcount** for per-capita money and turnout (F8: population | density
−0.23…−0.27 vs density | population −0.02…−0.09), **density** for land, networks, services distance. At lau consider
a cleaner wealth control than own revenue per inhabitant: income-tax shares per inhabitant (buildable from
`ro-local-budget-uat-revenue/income_tax_shares` ÷ population) correlates +0.76 with the business axis and is less
tangled with density (ρ +0.18 vs −0.30); share of indicators with R² ≥ 0.3 rises 0.12 → 0.19 with it (F6).

**4.2 Place profile on 4–5 axes (both a feature and a control).** Precompute in the pipeline a rank-PCA on the neutral
rate indicators per level (collapse |ρ| ≥ 0.95 duplicates and cap per dataset first), varimax-rotate, and publish each
place's axis scores as derived indicators with names:
- nuts3: Development · Age · Dispersion & transfers · Plain–mountain · Emigration (RC1–5; congruence ≥ 0.97 under
  leave-one-out). Drop RC6.
- lau: Business base · Land per inhabitant · Plain–mountain · Age · Transfer dependence (+ optional Service centre,
  Rooted vs in-migrant).
Use: (a) a "profile" card for any place (percentile on each axis + 3 nearest "twin" places by profile — the honest
comparison set); (b) "twins" make the best counterfactual: compare a place to places with the same profile instead of
the national average; (c) for any x–y pair show a badge **"two faces of one axis"** when both load ≥ 0.6 on the same
axis (80/300 nuts3 links; 13/29 lau). Keep identity and civic indicators out of the axes (they would otherwise enter
every control) and never compute axes with justice indicators.

**4.3 Do not control by an axis that x or y defines.** Use leave-twins-out scores (drop any indicator with |ρ| ≥ 0.95
to x or y before scoring) and still prefer named controls for the headline number: controlling by latent components
flipped ageing ~ dwellings from +0.59 to −0.35 (F16). Show the latent-axis partial only as a secondary "how much is
left beyond the place's profile".

**4.4 Always show Pearson and Spearman, flag big gaps.** density ~ GDP nuts3 r +0.85 / ρ +0.17 (București);
Hungarian share ~ GDP r −0.05 / ρ +0.54; population ~ transfers /inh r −0.07 / ρ −0.50 (tail). Rule: if |r − ρ| ≥ 0.25
say "a few places drive one of them" and offer log axes and "hide the most influential place".

**4.5 Between vs within counties.** Report the within-county sign agreement for both Pearson and Spearman and the
between-county ρ of county medians. density ~ own revenue at lau: Pearson same sign in 6/41 counties, Spearman 37/41,
between counties ρ −0.55 (F6). Also report η² (share of variance between counties): if η² > 0.6 (climate, RCP
indicators 0.8–0.9) the "lau" correlation is really a county map; if η² < 0.05 (SEAP procurement) it is local.

**4.6 Denominator awareness.** Tag every rate with its population (domicile vs resident vs voters list) and warn when a
pair mixes them or when either side is related to emigration: the deaths ratio is the domicile ÷ resident ratio
(ρ 1.00, F5); turnout ~ emigration has grown from −0.22 to −0.41 over four elections (F4).

**4.7 Collapse redundancy before counting links.** One indicator per near-duplicate family (|ρ| ≥ 0.95) and label
"same concept, two sources" pairs (voter-age shares vs population age shares, RCP vs observed climate, two turnout
series on the same day). Without it the link list is dominated by age structure (75 of 300 nuts3 links).

**4.8 Multiple testing and stability.** At nuts3 a residual scan over ~98,000 pairs produces |partial| ≈ 0.6 by
chance (n = 42, 6 controls); require (a) the same sign in an earlier period, (b) replication at lau where the data
exist, (c) survival when the most influential county is dropped. Examples: fire detections ~ interventions 2024
ρ +0.58 but 2022 +0.30 (fails a); emigrants ~ turnout 2016 / 2020 / 2024 −0.55 / −0.64 / −0.81 (passes).

**4.9 Small-denominator funnel.** For per-capita values at lau show spread by size class (transfers /inh IQR 3,214
lei in the smallest fifth vs 1,295 in the largest) and use ranks or shrinkage before ranking places.

**4.10 "Independent story" badge.** Compute each indicator's communality on the place axes; h² < 0.2 means "what a
place is does not predict this" — show per-place stories and time series instead of structural correlations (SEAP
procurement per inhabitant, EU / PNRR / Saligny paid shares, causes of death, road accidents).
