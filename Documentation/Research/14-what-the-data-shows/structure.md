# structure — the hidden dimensions of Romanian places (multivariate, cross-cutting)

Agent: `structure`. Data: scratch extract of `src/UI/public/data` (2026-12-17). Scripts and raw outputs:
`/private/tmp/claude-501/s/948579416433/scratchpad/research/structure/` (`prep.py` selection, `la.py` stdlib linear
algebra, `pca.py` rank-PCA + parallel analysis + varimax, `analyze.py` controls and link pairs, `scan.py` residual pair
scan, `verify_*.py`, `cand.py` example checks; outputs `out_*.txt`, `an_*.txt`, `scan_*.txt`).

Method in one paragraph: every indicator is turned into ranks (Spearman world), standardised, missing values set to the
middle rank; the correlation matrix is decomposed with block power iteration + Rayleigh–Ritz (stdlib Python);
the number of components is chosen by parallel analysis (95th percentile of eigenvalues of column-shuffled data, 20
shuffles at nuts3, 2 at lau); the kept components are varimax-rotated and named by their loadings. Two variants per
level: **neutral** (no civic / identity / justice indicators — used as controls) and **all** (civic + identity added,
justice never included anywhere in a PCA, so no component mixes justice with civic/identity). Justice indicators were
only correlated with neutral indicators.

---------------------------------------------------------------------------------------------------------------------

## 1. Nature of the data (seen as a whole)

**Selection.** Rate indicators only (aggregation `none`, not categorical), latest period with coverage ≥ 40 counties /
≥ 2,700 UATs, ≥ 10 distinct values and no single value > 50 % of places. Added derived rates where the site only has
counts: census 2021 shares (ethnicity, mother tongue, religion — missing cell taken as 0 because the categories are
listed per UAT; mode ≤ 75 % allowed for these), census activity and birthplace shares, and at lau per-1,000-inhabitant
versions of count datasets (budget revenue / expenditure lines, MF statements, ONRC, land fund, APIA, cadastre,
health/education units, permits…; denominator = population by domicile 2026).
- nuts3: 460 candidates → 339 after collapsing near-duplicates (|ρ| ≥ 0.95) → **274** after capping 8 per dataset
  (220 neutral, 30 civic, 24 identity); n = 42.
- lau: 397 candidates → 302 → **251** (198 neutral, 37 civic, 16 identity); n = 3,181.

**Redundancy is massive and it biases anything that counts pairs.** 121 of 460 nuts3 candidates and 95 of 397 lau
candidates are near-copies (|ρ| ≥ 0.95) of another one. Main clusters: the five `ro-voters-age-sex-*` datasets (10–20
shares each, almost identical between elections: e.g. lau men 18–24 local vs European ρ = 0.987), the
`ro-population-structure-nuts3` age bands vs `ro-census-age-shares` (share 0–14: ρ = 0.995), every `ro-roadapt-*` RCP
variant vs `ro-climate-uat` (heating degree days vs tmin_mean ρ = −0.97; hot days RCP8.5 vs observed hot days 0.97),
arable land share vs APIA physical blocks share (0.96), two hospital-bed series (0.95), and turnout local vs European
2024 at lau (ρ = 0.992 — same polling day). Consequence: 75 of the 300 nuts3 pairs in `links_found.tsv` involve a
voter-age share, 30 of them paired with a demographic rate (births, deaths, marriages, natural change) — the same age
structure measured twice.

**Shape.** At nuts3 p (220–274) > n (42): at most 41 non-zero eigenvalues; the "variance explained" is relative to p
and inflated by the redundant families, so read it as "how many indicators move together", not as a physical share.
Bucharest is a leverage point in Pearson terms almost everywhere: density vs GDP per inhabitant r = +0.85 but
ρ = +0.17 (n = 42, 2024–2026). At lau, per-capita money is heavy-tailed and its spread depends on size: transfers per
inhabitant (2025) median 3,662 lei / IQR 3,214 in the smallest fifth of UATs vs 1,941 / 1,295 in the largest fifth;
expenditure per inhabitant 6,404 vs 3,961 (population by domicile 2026 for the size classes).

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

In the **all** variant (civic + identity added) the same axes come back (Tucker-style match by eye: development, age,
density, climate, emigration) and two new ones appear at lau: **turnout vs people away** (RC5: turnout in the four
national elections +.60–.64; absent share −.51, born in EU −.48) and an **Orthodox-majority vs minority / non-Orthodox
axis** (RC6: Orthodox +.69, Romanian ethnicity +.63; Hungarian −.67, Greek Catholic −.59, Baptist −.53, Pentecostal
−.50, Roma −.48). At nuts3 no separate Hungarian/Transylvanian component exists: the Hungarian share rides on
Development (ρ with RC1 = +0.59; Orthodox share −0.43) — see finding 7.

**Stability (nuts3).** Jackknife: dropping București changes every component's loadings by little (Tucker congruence
0.98–1.00); dropping București + Ilfov 0.98–0.99 for RC1–5 and 0.81 for RC6; leave-one-county-out minimum congruence
RC1 0.99, RC2 0.99, RC3 0.98, RC4 0.98, RC5 0.97, RC6 0.88. RC1–RC5 are solid; RC6 is not a reliable axis.

**County-driven vs local (lau).** Share of each axis' rank variance between counties (η²): plain–mountain 0.61,
heat/emigration 0.57, age 0.35, land/sparse 0.33, business 0.31, born-here 0.23, transfer dependence 0.12, service
centre 0.11. Single indicators: RCP heat-wave length 0.88–0.93; SEAP procurement value per inhabitant **0.02**,
capital expenditure /1,000 0.04, transfers /inh 0.11, turnout 0.34, own revenue /inh 0.27, ageing index 0.34.

---------------------------------------------------------------------------------------------------------------------

## 2. Findings (best first)

**F1. Romania's counties differ along five stable axes, and the site's two controls cover only one of them.**
Development (22 %), age (12 %), dispersion/transfer dependence (9 %), plain–mountain (8 %), emigration (6 %) (nuts3,
220 neutral rate indicators, n = 42, latest periods 2021–2026). Correlation of the site's controls with the axes:
GDP/inh ↔ Development ρ = +0.92 (and ≈ 0 with the rest); density ↔ Dispersion −0.77 (and −0.33 with Age); **age**
(ageing index ↔ RC2 +0.93), **emigration** (absent share ↔ RC5 +0.84) and **climate** (tmin ↔ RC4 +0.88) are not
represented by size or wealth (|ρ| ≤ 0.2 with GDP; ageing ↔ density −0.30). Spice 1, confidence high.

**F2. Size + wealth leave most of the structure in place; adding age is the single biggest gain.** Median rank-R² of
the 220 neutral nuts3 indicators explained by: size + wealth 0.24 → + age 0.34 → + emigration 0.42 → + temperature
0.51 (6 components: 0.64). Share of indicators with R² ≥ 0.5: 19 % → 32 % → 38 % → 53 %. At lau (198 indicators):
0.12 → 0.17 → 0.18 → 0.22 (8 components 0.44). The indicators gaining most from age: ageing index +0.84, share 0–14
+0.81, births /1,000 +0.67, natural change +0.60, pensioners +0.56 — i.e. all of demography is invisible to the
current controls. Spice 1 (design-critical), confidence high.

**F3. Many links the site's link finder reports are "two faces of one axis".** Of the 300 nuts3 pairs in
`links_found.tsv`, 80 have both indicators loading ≥ 0.6 on the same rotated component (54 on Development, 12 on Age,
5 Emigration, 5 Dispersion, 4 Plain–mountain); of the 29 lau pairs whose indicators are both in the selection, 13 do
(7 on Age, 6 on Business base, all-variant). Partial ρ after controls (leave-twins-out
component scores so a pair never controls for itself):

| controls | nuts3 (300 pairs, median raw abs ρ 0.69): median abs partial / vanish (<0.2) / weak (<0.3) | lau (65 pairs, median 0.56) |
|---|---|---|
| size + wealth (site) | 0.54 / 9 / 22 | 0.35 / 6 / 22 |
| + age | 0.52 / 11 / 30 | **0.27 / 15 / 38** |
| + age + emigration + temperature | 0.46 / 17 / 52 | 0.24 / 17 / 45 |
| first 3 components | 0.44 / 32 / 81 | 0.32 / 15 / 28 |
| all components (6 / 8) | 0.33 / 64 / 120 | 0.13 / 50 / 61 |

At lau the age control alone removes 9 more pairs, e.g. pensioners share ~ natural change /1,000 (ρ −0.73, size+wealth
−0.70, **+age −0.27**), share 65+ ~ dwellings /1,000 (+0.70 → +0.61 → +0.39), natural change ~ voters women 25–34
local (+0.65 → +0.62 → +0.22). Spice 1, confidence high.

**F4. Turnout is mostly "who is on the rolls but abroad", and the effect has grown election after election.** nuts3:
emigrants /1,000 (2024) ~ parliamentary turnout (2024) n = 42, r = −0.72, ρ = −0.81, partial size+wealth −0.86,
+age −0.86, without București/Ilfov −0.84, most influential county (București) only moves ρ to −0.83; same pair 2020
ρ = −0.64, 2016 −0.55. lau: absent population share (2021) ~ parliamentary turnout: 2012 ρ = −0.22, 2016 −0.26,
2020 −0.34, 2024 −0.41 (partial size+wealth+age −0.21 → −0.40; same sign within 34 → 40 of 41 counties); European
2009 −0.28 → 2019 −0.39. In the all-variant PCA turnout loads on the emigration axis (nuts3 RC5: European turnout
−0.83, parliamentary −0.72) and at lau forms its own axis opposite absent/born-abroad shares. Tested explanation:
denominators by domicile include emigrants (F5 shows the same mechanism for deaths). Spice 3, confidence high
(the lau pair at 2020 already exists as `turnout-where-many-are-away`; the county version and the trend are new).

**F5. Two county death rates differ only by their denominator, and the gap is emigration.** Deaths /1,000 (vital
rates, domicile) vs deaths from all causes /100,000 residents, nuts3 2024: ρ = +0.90, but the ratio
(per-100k ÷ (per-1,000 × 100)) ranges from 0.88 (Ilfov) to 1.38 (Vaslui), median 1.13; the ratio correlates with
domicile ÷ resident population at ρ = 1.00 and with the absent population share at ρ = 0.99 (n = 42). Every
"per inhabitant" rate on the site silently picks one of two populations; in emigration counties a domicile-based rate
is understated by up to ~30 %. Spice 2, confidence high.

**F6. At lau, "own revenue per inhabitant" (the wealth control) is rank-negatively related to the size control, with a
Simpson pattern.** density (2024) ~ own revenue /inh (2024) n = 3,181: r = +0.15 but ρ = −0.23 (2021: −0.20). Within
counties Pearson has the overall (negative) sign in only 6/41 counties, Spearman in 37/41: the county seat (dense
and rich) makes Pearson positive, while among communes the denser ones are poorer per inhabitant. Between counties
(medians of UATs) ρ = −0.55: Dâmbovița, Prahova, Suceava, Iași have dense, poor communes; Caraș-Severin, Tulcea,
Hunedoara sparse, richer ones. Population size behaves the same (ρ −0.27, within-county 8/41). What own revenue
tracks, partialling density: income-tax shares /1,000 +0.65, firms /1,000 +0.53, employees /1,000 +0.56,
born-here share −0.44 (all same sign in 39–41/41 counties); land per inhabitant +0.27 raw but +0.03 after density.
Spice 1 (design-critical), confidence high.

**F7. The "Hungarian / Transylvanian" difference is part of Development at county level, and its own axis only at
UAT level.** nuts3: Hungarian share (census 2021) ~ GDP/inh (2024) Pearson r = −0.05 but ρ = +0.54 (without
București/Ilfov ρ +0.56); Orthodox share ~ GDP ρ −0.38. The Pearson/Spearman gap is București (no Hungarians, highest
GDP) — the rank view says the western/Transylvanian counties are the richer ones, the Pearson view says nothing. At
lau the identity axis (RC6 all-variant) is separate from business, age and density (|ρ| ≤ 0.11 with density,
own revenue, ageing index, emigrants for the score) and is geographic: residual pairs after the 8 neutral components
link Hungarian / Reformed / Greek Catholic shares to *shorter* dry spells (partial ≈ −0.36 to −0.40) — the
intra-Carpathian basin. Spice 2, confidence medium (identity data with unknown-category defect, §5). Not proposed as
an example (no share indicator exists on the site; see §4).

**F8. Per-capita state money is driven by headcount, not density — the site's "size" is the wrong size for it.**
lau 2024: transfers /inh ~ population (domicile) ρ = −0.50 (r = −0.07: tail-driven), partial size+wealth −0.38,
+age −0.34, same sign in 41/41 counties, 2021 ρ −0.54. Partial on each other (latest periods: money 2025, population and density 2026): population | density −0.23 vs
density | population −0.09 (transfers); expenditure /inh −0.24 vs −0.09; turnout −0.27 vs −0.02. Transfer dependence
is its own axis (lau RC5) nearly independent of density (−0.07) and wealth (+0.14), and only 12 % county-driven;
own revenue ~ transfers /inh (2025) ρ = +0.14, partial on density +0.05 — no visible equalisation. Spice 2, confidence high.

**F9. Rooted places are poorer places.** lau: born-here share (2021) ~ own revenue /inh (2021) n = 3,181, r = −0.38,
ρ = −0.45, partial size+wealth −0.47 (wealth is y; controls density+age), +age −0.47, within-county same sign 40/41
(Spearman), without București/Ilfov −0.45; with 2024 revenue ρ −0.44. Same axis as lau RC8 (born here vs born in
another county). Tested: density (no change), age (no change). Likely explanation (untested): in-migration goes where
jobs and income-tax base are. Spice 1, confidence high.

**F10. Counties that draw people from elsewhere host more loss-making firms.** nuts3: born in another county (2021)
~ share of filing firms with a net loss (MF, 2021) n = 42, r = +0.72, ρ = +0.71, partial size+wealth +0.62, +age
+0.61, without București/Ilfov +0.67, most influential county Teleorman (ρ → +0.77), with 2024 losses ρ +0.70.
Tested explanations, each as a single control: registrations /1,000 (→ +0.63), firms /1,000 (+0.62), sole-trader
share (+0.62), turnover per employee (+0.66), firm median age (+0.70) — none removes it. Top: Ilfov 55.5 % born
elsewhere / 31.7 % loss-making, București 40.2 / 31.8, Timiș 36.9 / 30.7; bottom Botoșani 7.8 / 21.6, Suceava 8.7 /
22.7. Seat ≠ activity caveat applies (firms register where founders live). Spice 2, confidence medium (n = 42, one
census year).

**F11. Age is independent of wealth among counties.** ageing index (2024) ~ GDP/inh (2024) n = 42, r = +0.07,
ρ = +0.18 (2021: +0.07), partial size +0.26. Old counties are both rich (Hunedoara, Brăila) and poor (Teleorman,
Olt); young ones both rich (Ilfov, Iași) and poor (Suceava, Botoșani). This is why "wealth" cannot stand in for age
(F2). Spice 1, confidence high.

**F12. Farm counties pay smaller pensions — mostly because they are poorer.** nuts3 2023: agriculture GVA share ~
average state pension ρ = −0.79, partial size+wealth −0.42, +age −0.50; 2020 ρ −0.79; without București/Ilfov −0.79.
Wealth removes half; what remains is large for n = 42. Spice 1, confidence medium.

**F13. Suburbs that receive newcomers send fewer children to school locally.** lau 2024: pupils per child 5–19 ~
domicile arrivals /1,000 ρ = −0.30 (r −0.20), partial size+wealth −0.33, +age −0.33, same sign 41/41 counties
(Pearson and Spearman); 2021 −0.19. lau RC6 (service centre vs commuter belt: Gheorgheni, Miercurea Ciuc vs Chinteni,
Bârnova, Paleu). Spice 1, confidence high.

**F14. What the structure does NOT explain (genuinely independent stories).** Lowest communality (h², share of the
indicator's rank variance on the kept components):
- nuts3: county-council PNRR share 0.08, baccalaureate session-2 pass rate 0.09, endocrine deaths 0.10, accredited
  hospitals share 0.10, infectious deaths 0.15, archaeological sites density 0.16, road accidents with injuries 0.17,
  medium-depth flood share 0.19, genitourinary deaths 0.19, council capital share 0.20, firm closure rate 0.23,
  beds per hospital 0.24, EU-projects spending share 0.25, Saligny paid share 0.26, enterprise birth rate 0.28,
  family doctor income 0.29, EU funds contracted /inh 0.30.
- lau: legacy "other revenue" budget lines 0.01–0.06 (noise), public libraries /1,000 0.06, loss-making share 0.06,
  closures per 100 firms 0.07, marriages /1,000 0.09, flood shares 0.09–0.12, RAN sites 0.13, **SEAP procurement
  value per inhabitant 0.14** (and county share only 0.02), Natura 2000 0.14, public-order spending 0.14, immigrants
  0.15, divorces 0.15, environmental-protection spending 0.16, family-doctor practices 0.18.
Reading: *public-money allocation* (procurement, EU, PNRR, Saligny paid shares) and *health outcomes by cause* are
not predictable from what a place is — that is where discretion, politics or data noise live, and where per-place
stories (not correlations with structure) should be told. Spice 2, confidence medium (low h² can also mean noise).

**F15. Pairs that stay strong beyond all structure are mostly the same concept measured twice.** nuts3 survivors
(|partial| ≥ 0.5 after the 6 components, leave-twins-out): marriages ~ voters women 65+ share (−0.73…−0.75),
births ~ voters women 25–34 (+0.61…+0.66), deaths /100k ~ median age (+0.59…+0.63), emigrants ~ turnout (−0.62),
pharmacies /10k ~ kindergartens /10k OSM (+0.62: OSM mapping density), fire detections ~ fire interventions (+0.59,
but only +0.30 in 2022 — unstable), born elsewhere ~ loss-making firms (+0.57, F10), agriculture GVA ~ state pension
(−0.55, F12). At lau the scan's top residual pairs are same-source twins (SEAP value vs SEAP contract counts +0.82,
pupils per child vs pupils /1,000 +0.80, employed share vs active share +0.79). Real-looking residual stories are
rare; the ones above are F4, F10, F12. Spice 1, confidence high.

**F16. Controlling for latent components can manufacture reversals.** lau: ageing index ~ dwellings /1,000 raw
ρ = +0.59 becomes −0.35 after the 8 components, because both define the Age component; same for ageing ~ occupied
dwellings (−0.34 → +0.36). With named controls (size+wealth+age) nothing flips (0 sign flips among the 365 link
pairs); with all components 4 flips at nuts3 and 4 at lau. Spice 0 (method), confidence high.

---------------------------------------------------------------------------------------------------------------------

## 3. Proposed site examples

All n verified at the given periods with the extract (nuts3 n = 42 unless said; lau n = 3,181). Pairs checked against
`existing_examples.tsv` (no repeated x/y pair).

```json
[
  {
    "id": "county-emigrants-and-turnout",
    "theme": "civic",
    "title": { "en": "Do counties that lose people abroad vote less, or just count them?", "ro": "Votează mai puțin județele care pierd oameni în străinătate sau doar îi numără?" },
    "question": { "en": "Is parliamentary turnout in 2024 lower in the counties with more permanent emigrants per 1,000 inhabitants?", "ro": "Este prezența la alegerile parlamentare din 2024 mai mică în județele cu mai mulți emigranți definitivi la 1.000 de locuitori?" },
    "x": { "ref": { "datasetId": "ro-domicile-migration-rates", "indicatorId": "emigrants_per_1000" }, "period": "2024" },
    "y": { "ref": { "datasetId": "ro-turnout-parliamentary", "indicatorId": "turnout" }, "period": "2024" },
    "level": "nuts3",
    "lookFor": { "en": "How tightly the counties follow a line, and whether it was as tight in 2016 and 2020: switch both periods and compare.", "ro": "Cât de strâns urmează județele o linie și dacă era la fel de strânsă în 2016 și 2020: schimbați ambele perioade și comparați." },
    "caveats": [
      { "en": "Turnout is computed on the electoral lists, which follow domicile and can still include people living abroad.", "ro": "Prezența se calculează pe listele electorale, care urmează domiciliul și pot include încă oameni care trăiesc în străinătate." },
      { "en": "Emigrants counted here are only those who declared a change of domicile abroad.", "ro": "Emigranții numărați aici sunt doar cei care și-au declarat schimbarea domiciliului în străinătate." }
    ]
  },
  {
    "id": "two-death-rates-two-populations",
    "theme": "two-sources",
    "title": { "en": "Two death rates for the same county: which population is the right one?", "ro": "Două rate ale deceselor pentru același județ: care populație este cea corectă?" },
    "question": { "en": "Do the deaths per 1,000 inhabitants and the deaths from all causes per 100,000 residents rank the counties the same way in 2024, and where do they part?", "ro": "Ordonează decesele la 1.000 de locuitori și decesele din toate cauzele la 100.000 de rezidenți județele la fel în 2024 și unde se despart?" },
    "x": { "ref": { "datasetId": "ro-vital-rates-uat", "indicatorId": "deaths_per_1000" }, "period": "2024" },
    "y": { "ref": { "datasetId": "ro-deaths-by-cause-per-100k", "indicatorId": "deaths_all_causes_per_100k" }, "period": "2024" },
    "level": "nuts3",
    "lookFor": { "en": "The counties above the line and those below it; then open the map of the absent population share and compare.", "ro": "Județele de deasupra liniei și cele de sub ea; apoi deschideți harta ponderii populației absente și comparați." },
    "caveats": [
      { "en": "One rate divides by the population by domicile, the other by the resident population; the deaths counted are the same kind.", "ro": "O rată se împarte la populația după domiciliu, cealaltă la populația rezidentă; decesele numărate sunt de același fel." }
    ]
  },
  {
    "id": "denser-communes-richer",
    "theme": "economy",
    "title": { "en": "Are denser places richer per inhabitant?", "ro": "Sunt locurile mai dens populate mai bogate pe locuitor?" },
    "question": { "en": "Do municipalities with more inhabitants per km² in 2024 also raise more own revenue per inhabitant?", "ro": "Localitățile cu mai mulți locuitori pe km² în 2024 strâng și mai multe venituri proprii pe locuitor?" },
    "x": { "ref": { "datasetId": "ro-population-density", "indicatorId": "population_density" }, "period": "2024" },
    "y": { "ref": { "datasetId": "ro-local-budget-per-capita", "indicatorId": "own_revenue_per_capita" }, "period": "2024" },
    "level": "lau",
    "lookFor": { "en": "Compare r with the rank correlation: if they disagree, a few big towns pull one of them. Then pick a single county and look again.", "ro": "Comparați r cu corelația rangurilor: dacă nu sunt de acord, câteva orașe mari o trag pe una dintre ele. Apoi alegeți un singur județ și priviți din nou." },
    "caveats": [
      { "en": "Own revenue includes the shares of income tax, which follow where employees live, not where they work.", "ro": "Veniturile proprii includ cotele din impozitul pe venit, care urmează locul unde locuiesc salariații, nu unde lucrează." }
    ]
  },
  {
    "id": "rooted-places-and-local-money",
    "theme": "people",
    "title": { "en": "Do places where almost everyone was born there have less money?", "ro": "Au mai puțini bani locurile în care aproape toți s-au născut acolo?" },
    "question": { "en": "Is own revenue per inhabitant lower where a larger share of the 2021 residents were born in the same place?", "ro": "Sunt veniturile proprii pe locuitor mai mici acolo unde o parte mai mare dintre rezidenții din 2021 s-au născut în același loc?" },
    "x": { "ref": { "datasetId": "ro-census-2021-birthplace-shares", "indicatorId": "born_here_share" }, "period": "2021" },
    "y": { "ref": { "datasetId": "ro-local-budget-per-capita", "indicatorId": "own_revenue_per_capita" }, "period": "2021" },
    "level": "lau",
    "lookFor": { "en": "Whether the pattern holds inside single counties, not only across the country; then try own revenue in a later year.", "ro": "Dacă tiparul se păstrează în interiorul unui singur județ, nu doar la nivelul țării; apoi încercați veniturile proprii dintr-un an ulterior." },
    "caveats": [
      { "en": "Birthplace is from the 2021 census; it says nothing about when people moved.", "ro": "Locul nașterii provine din recensământul din 2021; nu spune nimic despre momentul mutării." }
    ]
  },
  {
    "id": "newcomers-and-local-schools",
    "theme": "education",
    "title": { "en": "Do the children of newcomers go to school somewhere else?", "ro": "Merg copiii noilor veniți la școală în altă parte?" },
    "question": { "en": "Are there fewer pupils per school-age child in the places that receive more new residents per 1,000 inhabitants in 2024?", "ro": "Sunt mai puțini elevi la un copil de vârstă școlară în locurile care primesc mai mulți locuitori noi la 1.000 de locuitori în 2024?" },
    "x": { "ref": { "datasetId": "ro-domicile-migration-rates", "indicatorId": "domicile_arrivals_per_1000" }, "period": "2024" },
    "y": { "ref": { "datasetId": "ro-pupils-per-school-age-child", "indicatorId": "pupils_per_school_age_child" }, "period": "2024" },
    "level": "lau",
    "lookFor": { "en": "The communes around large cities: where do they sit? Then compare with a county seat.", "ro": "Comunele din jurul orașelor mari: unde se află? Apoi comparați cu reședința de județ." },
    "caveats": [
      { "en": "Pupils are counted where the school is, children where they live, so commuting moves the ratio.", "ro": "Elevii sunt numărați acolo unde este școala, copiii acolo unde locuiesc, așa că naveta mișcă raportul." }
    ]
  },
  {
    "id": "incomers-and-loss-making-firms",
    "theme": "economy",
    "title": { "en": "Do counties that draw people from elsewhere host more loss-making firms?", "ro": "Găzduiesc județele care atrag oameni din alte părți mai multe firme pe pierdere?" },
    "question": { "en": "Is the share of firms reporting a net loss in 2021 higher in the counties where more residents were born in another county?", "ro": "Este ponderea firmelor care raportează pierdere netă în 2021 mai mare în județele în care mai mulți rezidenți s-au născut în alt județ?" },
    "x": { "ref": { "datasetId": "ro-census-2021-birthplace-shares", "indicatorId": "born_in_other_county_share" }, "period": "2021" },
    "y": { "ref": { "datasetId": "ro-mf-statements-ratios", "indicatorId": "mf_loss_making_share" }, "period": "2021" },
    "level": "nuts3",
    "lookFor": { "en": "Compare the partial correlation with r, then hide București and Ilfov and see whether the line stays.", "ro": "Comparați corelația parțială cu r, apoi ascundeți Bucureștiul și Ilfovul și vedeți dacă linia rămâne." },
    "caveats": [
      { "en": "Firms are counted where their seat is registered, which is not always where they work.", "ro": "Firmele sunt numărate acolo unde este înregistrat sediul, care nu este întotdeauna locul în care lucrează." }
    ]
  },
  {
    "id": "farm-counties-pensions-or-wealth-3d",
    "theme": "economy",
    "title": { "en": "Farm counties, smaller pensions — or just poorer counties?", "ro": "Județe agricole, pensii mai mici — sau doar județe mai sărace?" },
    "question": { "en": "Is the average state pension lower where agriculture makes a bigger share of the economy, once GDP per inhabitant is taken into account?", "ro": "Este pensia medie de asigurări sociale de stat mai mică acolo unde agricultura are o pondere mai mare în economie, odată ce se ține seama de PIB-ul pe locuitor?" },
    "x": { "ref": { "datasetId": "ro-agriculture-shares-nuts3", "indicatorId": "agriculture_gva_share" }, "period": "2023" },
    "y": { "ref": { "datasetId": "ro-average-pension-county", "indicatorId": "average_pension_state_insurance" }, "period": "2023" },
    "z": { "ref": { "datasetId": "ro-gdp-nuts3", "indicatorId": "gdp_per_inhabitant" }, "period": "2023" },
    "level": "nuts3",
    "lookFor": { "en": "How much of r is left in the partial correlation once GDP is held constant; turn the chart to see pensions against GDP.", "ro": "Cât din r rămâne în corelația parțială odată ce PIB-ul este ținut constant; rotiți graficul pentru a vedea pensiile în funcție de PIB." },
    "caveats": [
      { "en": "Pensions reflect the jobs people had decades ago, the economy shares reflect today.", "ro": "Pensiile reflectă locurile de muncă de acum câteva decenii, ponderile din economie reflectă prezentul." }
    ]
  },
  {
    "id": "old-county-poor-county",
    "theme": "people",
    "title": { "en": "Is an old county a poor county?", "ro": "Este un județ îmbătrânit un județ sărac?" },
    "question": { "en": "Do the counties with more people aged 65+ per 100 children in 2024 have a lower GDP per inhabitant?", "ro": "Au județele cu mai multe persoane de 65+ ani la 100 de copii în 2024 un PIB pe locuitor mai mic?" },
    "x": { "ref": { "datasetId": "ro-ageing-index", "indicatorId": "ageing_index" }, "period": "2024" },
    "y": { "ref": { "datasetId": "ro-gdp-nuts3", "indicatorId": "gdp_per_inhabitant" }, "period": "2024" },
    "level": "nuts3",
    "lookFor": { "en": "Find old counties at the top and at the bottom of the chart, and young ones too.", "ro": "Găsiți județe îmbătrânite în partea de sus și în partea de jos a graficului, precum și județe tinere." },
    "caveats": [
      { "en": "GDP is counted where it is produced; commuters and firm seats move it between neighbouring counties.", "ro": "PIB-ul este socotit acolo unde este produs; navetiștii și sediile firmelor îl mută între județe vecine." }
    ]
  },
  {
    "id": "headcount-or-density-state-money-3d",
    "theme": "public-money",
    "title": { "en": "Headcount or density: what brings more state money per inhabitant?", "ro": "Numărul de locuitori sau densitatea: ce aduce mai mulți bani de la stat pe locuitor?" },
    "question": { "en": "Are transfers per inhabitant in 2024 higher in places with fewer inhabitants, in places with fewer inhabitants per km², or both?", "ro": "Sunt transferurile pe locuitor din 2024 mai mari în locurile cu mai puțini locuitori, în cele cu mai puțini locuitori pe km² sau în ambele?" },
    "x": { "ref": { "datasetId": "ro-population-uat", "indicatorId": "population_domicile" }, "period": "2024" },
    "y": { "ref": { "datasetId": "ro-local-budget-transfers-per-capita", "indicatorId": "transfers_per_capita" }, "period": "2024" },
    "z": { "ref": { "datasetId": "ro-population-density", "indicatorId": "population_density" }, "period": "2024" },
    "level": "lau",
    "lookFor": { "en": "Use a log scale for population; compare the partial correlation with r, then swap the population and density axes.", "ro": "Folosiți o scară logaritmică pentru populație; comparați corelația parțială cu r, apoi schimbați între ele axele populației și densității." },
    "caveats": [
      { "en": "In very small communes one project moves the ratio a lot; look at the spread, not only at the line.", "ro": "În comunele foarte mici, un singur proiect mișcă mult raportul; priviți împrăștierea, nu doar linia." }
    ]
  }
]
```

Verification (period-exact): county-emigrants-and-turnout n 42, ρ −0.81 (2020 −0.64, 2016 −0.55);
two-death-rates n 42, ρ +0.90; denser-communes-richer n 3,181, r +0.15 / ρ −0.23; rooted-places n 3,181, ρ −0.45;
newcomers-and-local-schools n 3,181, ρ −0.30; incomers-and-loss-making n 42, ρ +0.71; farm-counties n 42,
ρ −0.79, partial size+wealth −0.42; old-county-poor-county n 42, ρ +0.18; headcount-or-density n 3,181,
r −0.07 / ρ −0.50. None involves justice indicators.

---------------------------------------------------------------------------------------------------------------------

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

---------------------------------------------------------------------------------------------------------------------

## 5. Data problems worth reporting

1. **`ro-census-2021-ethnicity/ethnicity_unknown` missing in 688 of 3,181 UATs** (not zero: the listed categories sum
   to less than the total by > 1 % in all 688). In 612 of them the gap equals `mother_tongue_unknown`. Examples:
   RO_98202 Moșna total 2,421, listed 1,658 (mother tongue unknown 761); RO_98916 Scânteia 5,505 / 3,772 (1,731);
   RO_166869 Voinești 3,283 / 2,350 (932). Any share computed from listed categories (or an "unknown" share) is
   wrong there. Religion and mother tongue gaps are small (p90 0.4–0.5 %).
2. **The census "information not available" share is itself an emigration indicator**: mother-tongue-unknown share
   ~ absent population share ρ +0.45 (lau n = 3,021); median 7.4 %, p90 13.4 %, max 42.6 %. Minority shares are
   understated where many are away; say so next to any identity map.
3. **Two death rates differ only by denominator** (F5): Vaslui per-100k rate is 1.38 × the per-1,000 rate, Ilfov 0.88 ×.
   Not a defect, but the units ("inhabitants" vs "residents") should be explained where both appear.
4. **Legacy budget lines** (`ro-local-budget-uat-revenue/other_revenue_2011_2014`, `other_revenue_2015`,
   `other_revenue_2016_2022`, `ro-local-budget-uat-expenditure-title/other_expenditure_2006_2008`) behave as noise
   (h² 0.01–0.08 at lau); consider hiding them from pair finders.
5. **Turnout local vs European 2024 (lau) ρ 0.992** — same polling day; treat as one series in link finding.
6. **Fire detections (VIIRS) ~ fire interventions** (nuts3) unstable between years (2024 ρ +0.58, 2022 +0.30, n = 40):
   check whether the interventions series changed definition.

---------------------------------------------------------------------------------------------------------------------

## Summary (10 lines)

1. Counties differ on 5 stable axes: Development 22 %, Age 12 %, Dispersion/transfers 9 %, Plain–mountain 8 %, Emigration 6 % (rank-PCA, 220 indicators, n 42; leave-one-out congruence ≥ 0.97).
2. UATs: Business base, Land per inhabitant, Plain–mountain, Age, Transfer dependence (+ service centre, rootedness); identity is its own axis only at UAT level.
3. Size + wealth explain a median 24 % (nuts3) / 12 % (lau) of an indicator; adding age is the biggest single gain (→ 34 % / 17 %); lau links vanishing 6 → 15.
4. 80 of 300 county links are two faces of one axis; 75 involve voter-age shares (age measured twice).
5. Turnout tracks emigration and more so each election: county ρ −0.55 (2016) → −0.81 (2024); UAT −0.22 (2012) → −0.41 (2024).
6. Two county death rates differ only by denominator; their ratio = domicile ÷ resident population (ρ 1.00), up to 1.38 in Vaslui.
7. At UAT level the wealth control (own revenue /inh) is rank-negative to density (ρ −0.23) with a Simpson split (Pearson 6/41 vs Spearman 37/41 counties).
8. Per-capita state money follows headcount, not density (population | density −0.23 vs density | population −0.09); no equalisation vs own revenue (ρ +0.14).
9. Rooted places are poorer (born-here ~ own revenue ρ −0.45, 40/41 counties); counties drawing incomers host more loss-making firms (ρ +0.71, survives five controls).
10. Independent stories: procurement per inhabitant (h² 0.14, county share 0.02), EU/PNRR/Saligny shares, causes of death; data defect: ethnicity "unknown" missing in 688 UATs.
