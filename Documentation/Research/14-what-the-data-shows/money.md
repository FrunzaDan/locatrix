# money: economy and public money against everything else

Agent `money`, 2026-12-17. All numbers come from my own scripts on the scratch extract (`extract/`, built from
`src/UI/public/data` the same day). Scripts and working files: `/private/tmp/claude-501/s/948579416433/scratchpad/research/money/`
(`panel.py`, `align.py`, `cf_rob.py`, `did.py`, `xsec.py`, `bands.py`, `need.py`, `cont.py`, `growth.py`, `seap.py`,
`scan.mjs` → `scan_lau.tsv`, `verify.py`). Party codes → families in `ml.party_family` (PSD, PNL, UDMR, PDL, USL, ALDE,
PMP, USR, AUR, IND, OTHER; alliances that contain PSD and PNL are "PSD+PNL"). Bucharest (RO321 / RO_179132) is left
out of the UAT models.

**How "money by mayor's party" was computed** (findings 1–4, 9): UAT level; outcome y = log(1 + lei per inhabitant)
(population by domicile of the same year); county fixed effects by demeaning y and every regressor within the county
(Frisch–Waugh); regressors: dummies PSD, UDMR, other (reference PNL), log population, town/municipality dummy, share
65+; in some runs also log own revenue without income tax per inhabitant, log water km/1000, log sewer km/1000 (0 if
no network). Standard errors clustered by county (41 clusters, CR1). A coefficient b reads as "×exp(b)" against PNL
mayors in the same county with the same size/age profile. Mayor of year t = mayor elected at the last election
before most of year t (2013–2016 → 2012, 2017–2020 → 2016, 2021–2024 → 2020, 2025 → 2024). 2012 USL mayors (1,317)
are dropped (the alliance hides PSD vs PNL). Party = the label at election; mid-term switching is not followed, which
biases every gap toward zero. Group medians within population bands are given beside the models.

---------------------------------------------------------------------------------------------------------------------

## 1. Nature of the data

**Local budgets (MDLPA, `ro-local-budget-*`, UAT 1999–2025, n = 3,181 from 2014)**
- Annual execution. The UAT headline series (`ro-local-budget-uat/*`) run 1999–2025 without gaps; revenue by source
  2006–2025, but many lines change meaning or id with the form (other_revenue_2006, _2007_2008, … ; eu_amounts vs
  eu_amounts_2014_2020; county_fund only non-zero from 2023; ilfov_county_amounts 2024+). Never chain those.
- **"Own revenue" is not own.** In 2017–2018, own revenue − own revenue without income tax = income-tax shares +
  income-tax *equalisation* exactly (3,181/3,181 UATs). From 2023 it also includes the county council's fund
  (2024: own − excl = shares + equalisation + county fund in 3,154/3,181). In 2024, for the poorest tenth of UATs
  (by own revenue without income tax per inhabitant) the median share of "own revenue" that is equalisation is 29.7 %,
  and 46.6 % with the county fund; middle tenth 20.2 % / 35.2 %; richest tenth 6.8 % / 12.7 %. So
  `own_revenue_per_capita` and `own_revenue_share` partly measure redistribution, and they are the "wealth" control
  the link finder uses at lau. Use `own_revenue_excl_income_tax_per_capita` as the capacity measure.
- **Fiscal series breaks** (national sums, bn lei): VAT for decentralised spending 17.1 (2017) → 5.0 (2018) → 1.6 (2019)
  while subsidies and income-tax lines rose; own/total revenue jumps 0.523 → 0.587 in 2018. Equalisation moved from VAT
  to income tax in 2025: vat_equalisation 9.39 (2024) → 2.31 (2025), income_tax_equalisation 8.16 → 9.32; per-UAT
  median own revenue per inhabitant +23 % in one year (1,225 → 1,502 lei) while VAT amounts per inhabitant fell
  (1,384 → 1,015). Much of that is relabelling, not richer town halls.
- **"Capital expenditure" is title 71 only**: projects with EU money and PNRR are separate titles. 2023 (closure of the
  2014–2020 programmes): EU-project spending 16.1 bn vs capital 14.2 bn; capital share falls to 0.162, then 0.265 in
  2024. A falling capital share can be a shift of investment to the EU title.
- Heavy tails, tiny denominators: expenditure per inhabitant median 4,319 lei (2024), max 108,400 (Baldovinești,
  RO_125677, 970 inhabitants by domicile, 105 M lei revenue of which 100 M state subsidies). Subsidies per inhabitant
  2024: p1 64, median 1,254, p99 9,470, max 103,500.
- Per inhabitant uses **population by domicile**, which includes emigrants: domicile/resident (census 2021) median 1.08,
  >1.2 in 378 UATs, up to 1.81 Brebu Nou (300 vs 166), 2.57 Moșna (Iași, RO_98202), 2.14 Municipiul Vaslui (RO_161945).
  Money per *resident* in such places is up to 2× the published figure.
- Negative and >100 % values: own_revenue_share > 100 % in 5 UAT-years (2024: Oraș Negru Vodă RO_62397 118.7 %,
  Pielești RO_73629 118.5 %) — negative EU amounts (returned pre-financing) cut total revenue; state_subsidies < 0 in
  75 UAT-years (Vadu Izei 2023 −3.5 M); eu_amounts_2014_2020 < 0 in 381.

**National programmes (MDLPA)**
- PNDL I/II allocations: one list, 1 Oct 2018 (PNDL I n = 2,347, PNDL II n = 2,884 UATs). Saligny allocations: one
  list, Nov 2022 (3,091 UATs, 45.2 bn lei). Payments: PNDL 2019–2026 (UATs paid per year 1,735 / 2,350 / 2,154 /
  1,657 / 1,099 / 860 / 535 / 373), Saligny 2022–2026 (23 / 817 / 2,068 / 2,254 / 1,773), PNRR-MDLPA 2022–2026.
  National paid (bn): PNDL 2.0 (2019), 5.5, 5.1, 3.9, 1.9, 1.6, 0.9, 0.6 (2026); Saligny 0.05 (2022), 2.2, 11.3, 10.3,
  6.5; PNRR-MDLPA 0.02, 0.9, 3.7, 8.2, 7.3. PNDL payments before 2019 (the 2017–2018 peak years) are not in the data.
- **The Saligny allocation list is stale**: 30.4 bn paid 2022–2026 vs 45.2 bn allocated, but 433 of the 2,724 paid
  UATs were paid more than their Nov-2022 allocation, 68 more than twice, 4 with no allocation (Salcia RO_153936
  11.6 M; Șelimbăr; Poiana; Tichilești). Baldovinești: allocated 7.4 M (one water project) and paid 159.2 M
  (2024–2026); Oraș Aleșd RO_26699 7.1 → 106.8 M; Vadu Moldovei RO_150766 7.8 → 76.3 M; Gratia RO_153062 1.1 → 33.4 M.
  Hence `saligny_paid_share_of_allocation` reaches 1,225 % (Vânători, 2025) and is not a "share" for those places.
- Payments datasets list only paid UATs: a missing UAT means 0, not "no data". Allocations: missing = not on the list.

**Procurement (SEAP, 2022–2025)**: contracts only (no direct purchases, no framework ceilings). UATs with any contract:
1,636 (2022), 2,075, 2,666, 2,054 (2025). Value 23.8 / 45.9 / 46.7 / 45.5 bn; top-10 places hold 33–53 %; Bucharest 20 %
(2024) and 30 % (2025); Cluj-Napoca 9.6 bn in 2023 alone. 888 UATs with contracts in 2024 had none in 2025. Per inhabitant
it is extremely lumpy: ρ(2023, 2024) = −0.12 (n 3,164).

**Firms (MF statements 2008–2025, ONRC register)** — seat ≠ activity. Bucharest holds 9.8 % of domicile population,
27.6 % of firm employees and 36.9 % of net turnover (2024). Employees per 1,000: Buchin RO_51699 2,226 (4,478 employees,
2,012 inhabitants), Racovița RO_172509 1,987; turnover per employee 5.8 M lei in Cetatea de Baltă RO_3958. 2025
statements look incomplete or provisional: employees 4.23 M → 3.91 M (−7.5 %), down in every county (Tulcea −18.8 %,
Timiș −11.4 %), filers −2.3 %. Loss-making filers 216.5 k (2022) → 276.6 k → 320.1 k (2024): share 27.6 % → 34.6 %.

**Civic**: `mayor_party` has 167 codes (unit "party", not flagged categorical); 2012 is dominated by USL (1,317),
2016–2024 by PSD (1,677 / 1,362 / 1,674) and PNL (1,081 / 1,233 / 1,133), UDMR ~200. No county-council party data
exists; I proxy "the county's party" by the party with most mayors in the county (2024: PSD 24 counties, PNL 13, UDMR 4).

---------------------------------------------------------------------------------------------------------------------

## 2. Findings (best first)

**F1. County councils' discretionary fund goes more to mayors of the county's majority party.** Spice 3, confidence
high (proxy caveat).
`ro-local-budget-uat-revenue/county_fund` per inhabitant, lau, 2023–2025 (the line is ~0 before 2023). "Aligned" =
the mayor's party is the party with most mayors in that county. Model above + aligned dummy + party dummies:
b_aligned = +0.309 (se 0.082) 2023, +0.234 (0.067) 2024, +0.268 (0.085) 2025 (n ≈ 3,177, 41 counties) → about +26–36 %
per inhabitant. Adding log own revenue (excl. IT): unchanged (+0.309/+0.234/+0.269). Counties where the dominant party
has >50 % of mayors: +0.405 / +0.288 / +0.193. PSD-dominated counties only: +0.336 / +0.349 / +0.440 (19–24 counties);
PNL-dominated only: +0.350 / +0.233 / +0.107 (se 0.166). Excluding UDMR counties: +0.325 / +0.238 / +0.267.
Within-county sign: aligned median > non-aligned median in 29/41 (2023), 30/41 (2024), 32/41 (2025) counties
(e.g. 2025 Bihor 226 vs 64 lei, Dâmbovița 296 vs 78, Maramureș 208 vs 77; exceptions Prahova 70 vs 139, Mureș 116 vs
172 — where the mayor majority likely is not the council's). Placebo: alignment with the 2020 majority for 2025 money
+0.116 (0.056), half the size. Formula money shows no such premium: VAT equalisation b_aligned −0.130…+0.058,
income-tax equalisation −0.10…+0.14, mostly n.s. The county fund is strongly size-driven (ρ with log pop −0.73).

**F2. State subsidies to town halls swing with the party in government.** Spice 3, confidence high.
`ro-local-budget-uat-revenue/state_subsidies` per inhabitant, lau, 2013–2025. PSD − PNL coefficient by year (gov in
brackets): 2013 −0.015 (USL, both in gov), 2014 +0.272 (0.117) (PSD), 2015 +0.333 (0.155), 2017 +0.270 (0.076),
2018 +0.237 (0.088), 2019 +0.312 (0.091) (PSD–ALDE), 2020 +0.132 (0.093) (PNL), 2021 +0.040, 2022 +0.028, 2023 −0.027
(PSD+PNL), 2024 −0.090, 2025 −0.120 (0.049). Medians 2019, <2k inhabitants: PSD 729 vs PNL 445 lei; 2–5k 472 vs 346;
5–20k 291 vs 150. Same bands in 2021 (PNL gov, new mayors): <2k PSD 522 vs PNL 753; 2–5k 309 vs 307.
Difference-in-differences with UAT changes (same mayors, government changes): 2012 mayors, 2013 → 2014–15 (PNL leaves
government): PSD − PNL +0.352 (0.130), n 669; 2016 mayors, 2017–19 → 2020 (PNL takes over): −0.125 (0.092), n 2,745;
placebo inside the PSD government 2017 → 2018–19: +0.035 (0.085). Same DiD on total revenue: +0.104 (0.031), −0.075
(0.012), placebo +0.032; on capital spending +0.160 (0.086), −0.117 (0.041). Counties where the PSD median > PNL median vs the reverse: 28 vs 11
(2019), 19 vs 20 (2020), 12 vs 27 (2025). Caveats: payments lag contracts; party switching (many PSD-elected
mayors joined PNL in 2019–20) dilutes the 2020 test.

**F3. PNDL II (allocated under the PSD-led government, list Oct 2018) favoured PSD mayors; Saligny (2022 coalition)
shows no party gap.** Spice 3, confidence high for PNDL II.
PNDL II per inhabitant by mayor 2016: b_PSD = +0.440 (0.139) (≈ +55 %), unchanged with own revenue, water and sewer
controls (+0.438); UDMR −0.60 (0.43, n.s.). Any allocation: PSD 94 %, PNL 88 %, UDMR 78 %. Medians by band: <2k 3,713
vs 3,049; 2–5k 1,941 vs 1,854; 5–20k 1,003 vs 661; ≥20k 200 vs 107. Counties PSD median > PNL vs reverse: 24 vs 15. Saligny allocation (Nov 2022) by
mayor 2020: b_PSD −0.058 (0.057), UDMR −0.085 (0.102); band medians nearly identical (<2k 6,345 / 7,143 / 6,163; 2–5k
4,054 / 4,030 / 3,856). Groups example `pndl-by-mayor-party` already exists; the Saligny contrast is new.

**F4. PNRR money (MDLPA) is paid more to PNL mayors' places; Saligny payments lean PNL too.** Spice 3, confidence
medium (competitive calls = capacity could matter).
PNRR-MDLPA paid per inhabitant (0 if unpaid), with capacity controls: b_PSD −0.151 (0.083) 2023, −0.118 (0.137) 2024,
−0.347 (0.099) 2025, −0.241 (0.099) 2026. Medians 2025: PSD 28, PNL 81, UDMR 101 lei; any payment PSD 55 %, PNL 62 %.
County sign PNL > PSD in 26 of 31 counties (2025). Saligny paid: b_PSD −0.256 (0.133) 2024, −0.198 (0.115) 2025.
PNDL paid kept the PSD premium into 2019–2020 (+0.334, +0.346) and faded (+0.055 in 2022). SEAP per inhabitant 2024:
b_PSD −0.308 (0.118). I cannot see the ministry's leadership in the data; check who ran MDLPA before reading party.

**F5. Programme money per inhabitant is a size formula, not a need formula.** Spice 2, confidence high.
Spearman (partial controlling log pop + own revenue excl. IT 2022), n 3,180: Saligny allocation vs log pop −0.65
(−0.64); vs sewer km/1000 −0.23 (−0.10); vs share 65+ +0.39 (+0.07); vs employed share −0.22 (−0.03). PNDL II similar
(log pop −0.40; need partials ≤ |0.09|). Elasticity of Saligny total to population with county FE ≈ 0.41 (per-capita
slope −0.587): a commune 10× bigger gets ~2.6× the money. Need variables add almost nothing once size is in.
Transfers per inhabitant 2024: log pop −0.50 (−0.51), share 65+ +0.36 (+0.14).

**F6. EU money follows capacity; national money follows smallness.** Spice 2, confidence high.
EU funds contracted per inhabitant (2025-08): log pop +0.40 (+0.46), own revenue excl. IT +0.13 (partial +0.27);
EU-project spending share 2023: log pop +0.29 (+0.31). Opposite sign to PNDL/Saligny/county fund. PNRR paid is flat
on both (+0.00, +0.09). Within the party model EU funds show no PSD/PNL gap (+0.05, se 0.14).

**F7. Election-year bump: town halls sign contracts in 2024.** Spice 2, confidence medium (one election, 4 years).
Communes under 5,000 (n ≈ 2,375): SEAP contracts 2,046 (2022), 2,511, **5,261 (2024)**, 2,630 (2025); value 3.5 /
11.1 / 13.5 / 7.1 bn. Share of <2k communes with any contract 30 % / 49 % / 71 % / 48 %. Capital share of spending,
per-UAT spike index (share_t − mean of neighbours) is positive in 2016 (+0.033) and 2024 (+0.070) but ~0 or negative in
2000, 2004, 2008, 2012, 2020; the year after an election dips in 5 of 6 cycles (2001 −0.016, 2005 −0.044, 2009 −0.005,
2013 −0.040, 2017 −0.076; not 2021, +0.004). 2024 coincides with the Saligny/PNRR ramp (Saligny 2.2 → 11.3 bn), so timing ≠ intent.

**F8. Mayors' parties are re-elected more where more money was spent in the mandate.** Spice 2, confidence medium.
`mayor_continuity` = 1 (same party), lau, linear probability, county FE, incumbent-party dummies, size/town/age.
2024 (money 2021–24, n 3,106): kept-share by quartile of capital spending per inhabitant 0.65 / 0.69 / 0.71 / 0.75,
b per log unit +0.066 (0.014); Saligny paid 0.64 / 0.69 / 0.75 / 0.74, +0.012 (0.002); subsidies +0.030 (0.008);
PNDL paid +0.001 (n.s.). 2020 (money 2017–20, n 3,122): capital 0.62 → 0.71, +0.078 (0.013). Reverse causality
(stable, capable town halls both win and spend) is not excluded.

**F9. UDMR mayors' places get less programme money than PNL mayors in the same county.** Spice 2, confidence medium
(n ~200, few counties). Subsidies b_UDMR −0.41…−0.76 in 2017–2020 (2017 −0.758, se 0.082), −0.16…−0.30 later;
capital spending −0.19…−0.30 most years. PNDL I: −1.53 (0.29); medians <2k subsidies 2019 UDMR 171 vs PNL 445.

**F10. Public investment did not show up in later jobs, own revenue or population.** Spice 2, confidence medium.
Within county, controls size/town/age, n 3,180: PNDL paid 2019–22 per inhabitant → Δlog firm employees 2018–24
b = +0.003 (0.003), → Δlog own revenue excl. IT (2017/18 → 2023/24) +0.000, → Δlog population 2019–25 −0.001 (0.0005).
Capital spending 2016–19 and EU amounts 2016–20: all |b| ≤ 0.012, n.s., except capital → population +0.008 (0.002).
Raw ρ(PNDL paid per inh. 2020, registrations per 1,000 2024) = −0.14 (n 2,350).

**F11. Money–turnout links are mostly size.** Spice 1, confidence high.
ρ(local turnout 2020, Saligny allocation per inh.) = +0.54 (n 3,091). Per pp of turnout, log Saligny per inh. +0.033
(county FE) → +0.007 (0.003) with size/town/age/own revenue; PNDL II vs 2016 turnout +0.034 → +0.009 (n.s.); county
fund 2024 +0.033 → −0.003. The scan's partial with density as "size" still showed +0.33: density is the wrong size
control for per-inhabitant money (population is).

**F12. Subsidies are lumpy: last year's winners are not this year's.** Spice 1, confidence high.
ρ(subsidies per inh. 2019, 2021) = +0.22 (n 3,172); 2023 vs 2024 +0.35 (r 0.14); SEAP 2023 vs 2024 −0.12. Any single
year ranks projects, not places: use multi-year sums.

**F13. Firm employees fill the town hall's own coffers.** Spice 1, confidence high.
ρ(MF employees per 1,000, own revenue excl. IT per inh., 2024) = +0.49 (r 0.36, n 3,181). Scan (all lau pairs):
`mf_employees_per_1000` vs INS `employees_per_1000` partial +0.62 (existing two-sources example).

**F14. Counties with more minimum-income beneficiaries get more state subsidies.** Spice 1, nuts3, n 42, 2023:
ρ = +0.43 (r 0.45), partial (GDP per inhabitant) +0.26; without Bucharest +0.41.

**F15. Loss-making is persistent and rising.** ρ(loss-making share 2022, 2024) = +0.40 (n 3,180); national share
27.6 % → 34.6 %. Spice 1.

---------------------------------------------------------------------------------------------------------------------

## 3. Proposed site examples

Correlations (format of `correlations.json`); n verified at the given periods (lau unless stated).

```json
[
{"id":"money-own-revenue-or-equalisation","theme":"two-sources",
 "title":{"en":"How much of 'own revenue' is the town hall's own?","ro":"Cât din „veniturile proprii” sunt ale primăriei?"},
 "question":{"en":"How far apart are own revenue per inhabitant and own revenue without the income-tax shares in 2024, and in which municipalities is the gap largest?","ro":"Cât de departe sunt în 2024 veniturile proprii pe locuitor de veniturile proprii fără cotele din impozitul pe venit și în ce localități e distanța cea mai mare?"},
 "x":{"ref":{"datasetId":"ro-local-budget-per-capita","indicatorId":"own_revenue_excl_income_tax_per_capita"},"period":"2024"},
 "y":{"ref":{"datasetId":"ro-local-budget-per-capita","indicatorId":"own_revenue_per_capita"},"period":"2024"},
 "level":"lau",
 "lookFor":{"en":"The places far above the others at the left: little money of their own, yet high 'own revenue'. Then look at 2025.","ro":"Localitățile mult deasupra celorlalte în stânga: puțini bani proprii, dar „venituri proprii” mari. Apoi priviți anul 2025."},
 "caveats":[{"en":"The budget form counts income-tax shares, income-tax amounts for equalising budgets and, from 2023, the county council's fund as own revenue.","ro":"Formularul de buget socotește drept venituri proprii cotele din impozitul pe venit, sumele din impozitul pe venit pentru echilibrare și, din 2023, fondul consiliului județean."}]},
{"id":"money-county-fund-and-size","theme":"public-money",
 "title":{"en":"Who gets the county council's fund?","ro":"Cine primește fondul consiliului județean?"},
 "question":{"en":"Does the money municipalities receive from the county council's fund in 2024 follow their population?","ro":"Urmează banii primiți de localități în 2024 din fondul consiliului județean populația lor?"},
 "x":{"ref":{"datasetId":"ro-population-uat","indicatorId":"population_domicile"},"period":"2024"},
 "y":{"ref":{"datasetId":"ro-local-budget-uat-revenue","indicatorId":"county_fund"},"period":"2024"},
 "level":"lau",
 "lookFor":{"en":"Places of the same size at very different heights; then group them by county and by the mayor's party in the Groups tab.","ro":"Localități de aceeași mărime la înălțimi foarte diferite; apoi grupați-le după județ și după partidul primarului în fila Grupuri."},
 "caveats":[{"en":"The county council decides this fund; the line is almost empty before 2023, when such money was booked elsewhere.","ro":"Consiliul județean decide acest fond; linia e aproape goală înainte de 2023, când acești bani erau înregistrați în altă parte."}]},
{"id":"hard-subsidies-after-government-change","theme":"hard-questions",
 "title":{"en":"Did state subsidies change places when the government changed?","ro":"Și-au schimbat subvențiile statului localitățile când s-a schimbat guvernul?"},
 "question":{"en":"Did the municipalities that received the most state subsidies per inhabitant in 2019 still receive the most in 2021?","ro":"Localitățile care au primit cele mai multe subvenții de la stat pe locuitor în 2019 au primit tot cele mai multe în 2021?"},
 "x":{"ref":{"datasetId":"ro-local-budget-transfers-per-capita","indicatorId":"subsidies_per_capita"},"period":"2019"},
 "y":{"ref":{"datasetId":"ro-local-budget-transfers-per-capita","indicatorId":"subsidies_per_capita"},"period":"2021"},
 "level":"lau",
 "lookFor":{"en":"How many places fall far below the diagonal; then compare the two years in the Groups tab by the party of the mayor elected in 2016 and in 2020.","ro":"Câte localități cad mult sub diagonală; apoi comparați cei doi ani în fila Grupuri după partidul primarului ales în 2016 și în 2020."},
 "caveats":[{"en":"Subsidies follow projects that last several years, so a single year is lumpy.","ro":"Subvențiile urmează proiecte de mai mulți ani, așa că un singur an e neregulat."},{"en":"Mayors changed in autumn 2020; some had changed party before.","ro":"Primarii s-au schimbat în toamna lui 2020; unii schimbaseră partidul înainte."}]},
{"id":"money-saligny-where-pipes-are-missing-3d","theme":"public-money",
 "title":{"en":"Saligny money: missing pipes or small places?","ro":"Banii Saligny: țevi lipsă sau localități mici?"},
 "question":{"en":"Did the Anghel Saligny allocation per inhabitant go to municipalities with little water network, or to the least dense ones?","ro":"A mers alocarea Anghel Saligny pe locuitor spre localitățile cu rețea de apă puțină sau spre cele mai puțin dense?"},
 "x":{"ref":{"datasetId":"ro-water-sewer-network-ratios","indicatorId":"water_network_km_per_1000"},"period":"2022"},
 "y":{"ref":{"datasetId":"ro-public-money-per-inhabitant","indicatorId":"saligny_allocated_per_inhabitant"},"period":"2022-11"},
 "z":{"ref":{"datasetId":"ro-population-density","indicatorId":"population_density"},"period":"2022"},
 "level":"lau",
 "lookFor":{"en":"Turn the cube: does the height follow the network axis or the density axis?","ro":"Rotiți cubul: înălțimea urmează axa rețelei sau axa densității?"},
 "caveats":[{"en":"Places with no water network are missing from the network indicator.","ro":"Localitățile fără rețea de apă lipsesc din indicatorul rețelei."},{"en":"The November 2022 list is not the last one: some places were later paid much more than listed.","ro":"Lista din noiembrie 2022 nu e ultima: unele localități au primit ulterior plăți mult mai mari decât cele din listă."}]},
{"id":"hard-saligny-and-local-turnout-3d","theme":"hard-questions",
 "title":{"en":"Does Saligny money go where people vote for their mayor?","ro":"Merg banii Saligny unde oamenii votează la alegerile locale?"},
 "question":{"en":"Did municipalities with a higher local-election turnout in 2020 receive a larger Saligny allocation per inhabitant, once their density is in view?","ro":"Au primit localitățile cu prezență mai mare la alegerile locale din 2020 o alocare Saligny mai mare pe locuitor, odată ce densitatea lor e la vedere?"},
 "x":{"ref":{"datasetId":"ro-turnout-local","indicatorId":"turnout"},"period":"2020"},
 "y":{"ref":{"datasetId":"ro-public-money-per-inhabitant","indicatorId":"saligny_allocated_per_inhabitant"},"period":"2022-11"},
 "z":{"ref":{"datasetId":"ro-population-density","indicatorId":"population_density"},"period":"2022"},
 "level":"lau",
 "lookFor":{"en":"Whether the rise with turnout survives among places of similar density, or the small dense-turnout villages carry it.","ro":"Dacă creșterea cu prezența rezistă între localități cu densitate asemănătoare sau o duc satele mici cu prezență mare."},
 "caveats":[{"en":"Small communes both vote more in local elections and get more per inhabitant from a project of fixed cost.","ro":"Comunele mici votează mai mult la alegerile locale și primesc mai mult pe locuitor dintr-un proiect cu cost fix."},{"en":"Turnout above 100 % exists in AEP's data where voters on other lists vote.","ro":"În datele AEP există prezență peste 100 % unde votează alegători de pe alte liste."}]},
{"id":"hard-procurement-in-the-election-year","theme":"hard-questions",
 "title":{"en":"Do town halls sign more in an election year?","ro":"Semnează primăriile mai mult în anul alegerilor?"},
 "question":{"en":"How does the procurement contract value per inhabitant of each town hall in the election year 2024 compare with 2023?","ro":"Cum se compară valoarea contractelor de achiziții pe locuitor a fiecărei primării în anul electoral 2024 cu 2023?"},
 "x":{"ref":{"datasetId":"ro-public-money-per-inhabitant","indicatorId":"seap_town_hall_per_inhabitant"},"period":"2023"},
 "y":{"ref":{"datasetId":"ro-public-money-per-inhabitant","indicatorId":"seap_town_hall_per_inhabitant"},"period":"2024"},
 "level":"lau",
 "lookFor":{"en":"The row of places at zero in 2023 that signed in 2024, and the other way round; then switch y to 2025.","ro":"Rândul de localități cu zero în 2023 care au semnat în 2024 și invers; apoi treceți y pe 2025."},
 "caveats":[{"en":"2024 is also when Saligny and PNRR works were contracted; contracts only, without direct purchases.","ro":"În 2024 s-au contractat și lucrările Saligny și PNRR; doar contracte, fără achiziții directe."}]},
{"id":"money-building-in-the-election-year","theme":"public-money",
 "title":{"en":"Did town halls build more in the election year?","ro":"Au construit primăriile mai mult în anul alegerilor?"},
 "question":{"en":"How does each municipality's capital expenditure share in 2024 compare with 2023?","ro":"Cum se compară ponderea cheltuielilor de capital a fiecărei localități în 2024 cu 2023?"},
 "x":{"ref":{"datasetId":"ro-local-budget-spending-shares","indicatorId":"capital_expenditure_share"},"period":"2023"},
 "y":{"ref":{"datasetId":"ro-local-budget-spending-shares","indicatorId":"capital_expenditure_share"},"period":"2024"},
 "level":"lau",
 "lookFor":{"en":"How many places sit above the diagonal; then repeat with 2015 and 2016, and 2019 and 2020.","ro":"Câte localități stau deasupra diagonalei; apoi repetați cu 2015 și 2016, și cu 2019 și 2020."},
 "caveats":[{"en":"Projects with EU funds or PNRR are separate titles; in 2023 much investment was booked there.","ro":"Proiectele cu fonduri UE sau PNRR sunt titluri separate; în 2023 multă investiție a fost înregistrată acolo."}]},
{"id":"economy-employees-and-own-money-3d","theme":"economy",
 "title":{"en":"Do firms' employees pay for the town hall?","ro":"Plătesc angajații firmelor primăria?"},
 "question":{"en":"Do municipalities whose firms employ more people per 1,000 inhabitants raise more own revenue without the income-tax shares, at similar density?","ro":"Localitățile ale căror firme au mai mulți angajați la 1.000 de locuitori strâng mai multe venituri proprii fără cotele din impozitul pe venit, la densitate asemănătoare?"},
 "x":{"ref":{"datasetId":"ro-mf-statements-ratios","indicatorId":"mf_employees_per_1000"},"period":"2024"},
 "y":{"ref":{"datasetId":"ro-local-budget-per-capita","indicatorId":"own_revenue_excl_income_tax_per_capita"},"period":"2024"},
 "z":{"ref":{"datasetId":"ro-population-density","indicatorId":"population_density"},"period":"2024"},
 "level":"lau",
 "lookFor":{"en":"The places far right with few inhabitants: a firm's seat, not its workplace.","ro":"Localitățile din extrema dreaptă cu puțini locuitori: sediul unei firme, nu locul ei de muncă."},
 "caveats":[{"en":"Employees are counted where the firm is seated.","ro":"Angajații sunt numărați acolo unde firma își are sediul."}]},
{"id":"hard-pndl-money-then-new-firms","theme":"hard-questions",
 "title":{"en":"PNDL money first, new firms later?","ro":"Întâi bani PNDL, apoi firme noi?"},
 "question":{"en":"Did municipalities paid more PNDL money per inhabitant in 2020 register more firms per 1,000 inhabitants in 2024?","ro":"Au înregistrat în 2024 mai multe firme la 1.000 de locuitori localitățile care au primit în 2020 mai mulți bani PNDL pe locuitor?"},
 "x":{"ref":{"datasetId":"ro-public-money-per-inhabitant","indicatorId":"pndl_paid_per_inhabitant"},"period":"2020"},
 "y":{"ref":{"datasetId":"ro-onrc-registrations-per-1000","indicatorId":"registrations_per_1000"},"period":"2024"},
 "level":"lau",
 "lookFor":{"en":"Whether any slope appears at all, and whether it changes among places of similar size.","ro":"Dacă apare vreo pantă și dacă se schimbă între localități de mărime asemănătoare."},
 "caveats":[{"en":"Only municipalities paid in 2020 appear; a road or pipe may take longer than four years to matter.","ro":"Apar doar localitățile plătite în 2020; un drum sau o conductă poate conta abia după mai mult de patru ani."}]},
{"id":"money-eu-experience-and-pnrr","theme":"public-money",
 "title":{"en":"Do places used to EU projects get PNRR money?","ro":"Primesc bani PNRR localitățile obișnuite cu proiecte UE?"},
 "question":{"en":"Were municipalities with a larger share of spending on EU-funded projects in 2021 paid more PNRR money per inhabitant in 2025?","ro":"Au primit în 2025 mai mulți bani PNRR pe locuitor localitățile cu o pondere mai mare a cheltuielilor pe proiecte cu fonduri UE în 2021?"},
 "x":{"ref":{"datasetId":"ro-local-budget-spending-shares","indicatorId":"eu_projects_expenditure_share"},"period":"2021"},
 "y":{"ref":{"datasetId":"ro-public-money-per-inhabitant","indicatorId":"pnrr_mdlpa_paid_per_inhabitant"},"period":"2025"},
 "level":"lau",
 "lookFor":{"en":"The many places at zero EU share: are they paid less PNRR money than the rest?","ro":"Multele localități cu pondere UE zero: primesc mai puțini bani PNRR decât restul?"},
 "caveats":[{"en":"Only PNRR money paid by the development ministry; municipalities not paid in 2025 do not appear.","ro":"Doar banii PNRR plătiți de ministerul dezvoltării; localitățile neplătite în 2025 nu apar."}]},
{"id":"money-equalisation-changed-label","theme":"two-sources",
 "title":{"en":"Did equalisation money only change its label?","ro":"Și-au schimbat banii de echilibrare doar eticheta?"},
 "question":{"en":"Did the municipalities that received the most VAT for equalising budgets in 2024 receive the most income-tax amounts for equalisation in 2025?","ro":"Au primit în 2025 cele mai multe sume din impozitul pe venit pentru echilibrare localitățile care au primit în 2024 cele mai multe sume din TVA pentru echilibrare?"},
 "x":{"ref":{"datasetId":"ro-local-budget-uat-revenue","indicatorId":"vat_equalisation"},"period":"2024"},
 "y":{"ref":{"datasetId":"ro-local-budget-uat-revenue","indicatorId":"income_tax_equalisation"},"period":"2025"},
 "level":"lau",
 "lookFor":{"en":"Whether the places keep their order; then compare 2024 with 2025 for each line separately.","ro":"Dacă localitățile își păstrează ordinea; apoi comparați 2024 cu 2025 pentru fiecare linie separat."},
 "caveats":[{"en":"Income-tax equalisation is counted as own revenue; VAT equalisation is not, so own revenue rose in 2025 without new local taxes.","ro":"Sumele din impozitul pe venit pentru echilibrare sunt socotite venituri proprii, cele din TVA nu, așa că veniturile proprii au crescut în 2025 fără taxe locale noi."}]},
{"id":"economy-losses-a-habit-of-the-place","theme":"economy",
 "title":{"en":"Is losing money a habit of the place?","ro":"Este pierderea un obicei al locului?"},
 "question":{"en":"Do municipalities with a larger share of loss-making firms in 2022 still have one in 2024?","ro":"Localitățile cu o pondere mai mare de firme cu pierderi în 2022 o au în continuare în 2024?"},
 "x":{"ref":{"datasetId":"ro-mf-statements-ratios","indicatorId":"mf_loss_making_share"},"period":"2022"},
 "y":{"ref":{"datasetId":"ro-mf-statements-ratios","indicatorId":"mf_loss_making_share"},"period":"2024"},
 "level":"lau",
 "lookFor":{"en":"How far the cloud sits above the diagonal, and the small places at 0 % or 100 %.","ro":"Cât de sus stă norul față de diagonală și localitățile mici la 0 % sau 100 %."},
 "caveats":[{"en":"In a place with a handful of firms one firm moves the share a lot.","ro":"Într-o localitate cu câteva firme, o singură firmă mișcă mult ponderea."}]},
{"id":"money-minimum-income-and-subsidies","theme":"public-money",
 "title":{"en":"Do state subsidies go where minimum income is paid?","ro":"Merg subvențiile statului unde se plătește venitul minim?"},
 "question":{"en":"Did counties with more minimum-income beneficiaries per 1,000 inhabitants in 2023 receive more state subsidies per inhabitant in their local budgets?","ro":"Au primit în 2023 mai multe subvenții de la stat pe locuitor în bugetele locale județele cu mai mulți beneficiari de venit minim la 1.000 de locuitori?"},
 "x":{"ref":{"datasetId":"ro-minimum-income-per-1000","indicatorId":"vmg_beneficiaries_per_1000"},"period":"2023"},
 "y":{"ref":{"datasetId":"ro-local-budget-transfers-per-capita","indicatorId":"subsidies_per_capita"},"period":"2023"},
 "level":"nuts3",
 "lookFor":{"en":"Whether the rise holds without the richest counties; then add GDP per inhabitant as z.","ro":"Dacă creșterea se menține fără județele cele mai bogate; apoi adăugați PIB-ul pe locuitor ca z."},
 "caveats":[{"en":"Subsidies pay mostly for investment projects, not for social aid.","ro":"Subvențiile plătesc mai ales proiecte de investiții, nu ajutoare sociale."}]}
]
```

Groups-tab examples (format of `groups.json`, same rules; these carry the party findings, which a 2D scatter cannot):

```json
[
{"id":"subsidies-2019-by-mayor-party","title":{"en":"Under one government: subsidies by the mayor's party","ro":"Sub un guvern: subvenții după partidul primarului"},
 "question":{"en":"How did state subsidies per inhabitant in 2019 compare between municipalities whose mayor was elected in 2016 for different parties?","ro":"Cum s-au comparat în 2019 subvențiile de la stat pe locuitor între localitățile al căror primar a fost ales în 2016 din partea unor partide diferite?"},
 "indicator":{"ref":{"datasetId":"ro-local-budget-transfers-per-capita","indicatorId":"subsidies_per_capita"},"period":"2019"},
 "level":"lau","by":"indicator","byIndicator":{"ref":{"datasetId":"ro-mayor-party","indicatorId":"mayor_party"},"period":"2016"},"within":true,
 "lookFor":{"en":"The medians inside each size band; then open the same view for 2021 with the mayors of 2020.","ro":"Medianele din fiecare clasă de mărime; apoi deschideți aceeași vedere pentru 2021 cu primarii din 2020."},
 "caveats":[{"en":"Who governed changed in November 2019; payments follow contracts signed earlier.","ro":"Guvernul s-a schimbat în noiembrie 2019; plățile urmează contracte semnate înainte."},{"en":"The party is the one the mayor was elected for.","ro":"Partidul este cel din partea căruia a fost ales primarul."}]},
{"id":"subsidies-2021-by-mayor-party","title":{"en":"Under the next government: subsidies by the mayor's party","ro":"Sub guvernul următor: subvenții după partidul primarului"},
 "question":{"en":"How did state subsidies per inhabitant in 2021 compare between municipalities whose mayor was elected in 2020 for different parties?","ro":"Cum s-au comparat în 2021 subvențiile de la stat pe locuitor între localitățile al căror primar a fost ales în 2020 din partea unor partide diferite?"},
 "indicator":{"ref":{"datasetId":"ro-local-budget-transfers-per-capita","indicatorId":"subsidies_per_capita"},"period":"2021"},
 "level":"lau","by":"indicator","byIndicator":{"ref":{"datasetId":"ro-mayor-party","indicatorId":"mayor_party"},"period":"2020"},"within":true,
 "lookFor":{"en":"Whether the order of the parties' medians is the one of 2019.","ro":"Dacă ordinea medianelor partidelor este cea din 2019."},
 "caveats":[{"en":"Many mayors changed party before the 2020 election.","ro":"Mulți primari și-au schimbat partidul înainte de alegerile din 2020."}]},
{"id":"county-fund-by-mayor-party","title":{"en":"Does the county council's fund follow the mayor's party?","ro":"Urmează fondul consiliului județean partidul primarului?"},
 "question":{"en":"How did the money from the county council's fund per inhabitant in 2025 compare between municipalities whose mayor was elected in 2024 for different parties?","ro":"Cum s-au comparat în 2025 banii din fondul consiliului județean pe locuitor între localitățile al căror primar a fost ales în 2024 din partea unor partide diferite?"},
 "indicator":{"ref":{"datasetId":"ro-local-budget-uat-revenue","indicatorId":"county_fund"},"period":"2025"},
 "level":"lau","by":"indicator","byIndicator":{"ref":{"datasetId":"ro-mayor-party","indicatorId":"mayor_party"},"period":"2024"},"perInhabitant":true,"within":true,
 "lookFor":{"en":"The size bands first; then pick one county on the map and compare its mayors' parties with the party that leads its council.","ro":"Întâi clasele de mărime; apoi alegeți un județ pe hartă și comparați partidele primarilor săi cu partidul care conduce consiliul."},
 "caveats":[{"en":"Each county council decides its own fund; a national comparison mixes 41 councils of different colours.","ro":"Fiecare consiliu județean își decide fondul; o comparație națională amestecă 41 de consilii de culori diferite."}]},
{"id":"pnrr-paid-by-mayor-party","title":{"en":"Does PNRR money follow the mayor's party?","ro":"Urmează banii PNRR partidul primarului?"},
 "question":{"en":"How did PNRR money paid per inhabitant by the development ministry in 2025 compare between municipalities whose mayor was elected in 2024 for different parties?","ro":"Cum s-au comparat în 2025 banii PNRR plătiți pe locuitor de ministerul dezvoltării între localitățile al căror primar a fost ales în 2024 din partea unor partide diferite?"},
 "indicator":{"ref":{"datasetId":"ro-public-money-per-inhabitant","indicatorId":"pnrr_mdlpa_paid_per_inhabitant"},"period":"2025"},
 "level":"lau","by":"indicator","byIndicator":{"ref":{"datasetId":"ro-mayor-party","indicatorId":"mayor_party"},"period":"2024"},"within":true,
 "lookFor":{"en":"Whether the gap between the two largest parties holds in every size band.","ro":"Dacă distanța dintre cele mai mari două partide se menține în fiecare clasă de mărime."},
 "caveats":[{"en":"PNRR money is won in calls; a town hall's capacity to apply matters. Unpaid municipalities do not appear.","ro":"Banii PNRR se câștigă prin apeluri; contează capacitatea primăriei de a aplica. Localitățile neplătite nu apar."}]},
{"id":"capital-spending-by-mayor-continuity","title":{"en":"Do mayors who build keep their party in office?","ro":"Primarii care construiesc își păstrează partidul la putere?"},
 "question":{"en":"How did capital expenditure per inhabitant in 2023 compare between municipalities whose mayor's party was kept in 2024 and those where it changed?","ro":"Cum s-au comparat cheltuielile de capital pe locuitor din 2023 între localitățile în care partidul primarului s-a păstrat în 2024 și cele în care s-a schimbat?"},
 "indicator":{"ref":{"datasetId":"ro-local-budget-uat","indicatorId":"local_budget_capital_expenditure"},"period":"2023"},
 "level":"lau","by":"indicator","byIndicator":{"ref":{"datasetId":"ro-mayor-continuity","indicatorId":"mayor_continuity"},"period":"2024"},"perInhabitant":true,"within":true,
 "lookFor":{"en":"The same-party group against the changed-party group, inside each size band.","ro":"Grupul cu același partid față de grupul cu partid schimbat, în fiecare clasă de mărime."},
 "caveats":[{"en":"The direction is open: capable town halls may both build more and be re-elected.","ro":"Direcția e deschisă: primăriile capabile pot și construi mai mult, și fi realese."}]}
]
```

---------------------------------------------------------------------------------------------------------------------

## 4. What a general "what does the data show" mechanism needs (from cases here)

1. **The right size control per pair.** Per-inhabitant money is driven by *population* (fixed-cost projects:
   Saligny per inh. ∝ pop^−0.59), not density. With density as "size", Saligny vs local turnout kept partial +0.33;
   with log population + county it fell to ~+0.007/pp (F11). Rule: if either axis is "per inhabitant" of a lump-sum
   flow, control log population (and show it).
2. **Within-parent (county fixed effects) as a default lens** for lau, and sign agreement across parents. The party
   gaps exist only within county (PSD and PNL dominate different regions); the county fund alignment is defined only
   inside a county (29–32/41 counties agree).
3. **Derived categories** the user cannot build today: "mayor's party = the county's dominant party" (F1); "same party
   as the national government in year t" (F2). A grouping builder that compares a place's category with its parent's
   modal category, or with a per-year lookup (government by year, from cited config), would expose both.
4. **Change views / DiD**: the strongest evidence was the change of a place's value when the government changed,
   against a placebo period (F2). Offer "Δ between two periods" and "group gap per year" (a line of group medians
   over time) — a single year hid the swing (2022 transfers-by-mayor-party example shows nothing because the
   government was a PSD+PNL coalition).
5. **Log or rank by default for money**: per-capita money spans 5 orders of magnitude; Pearson vs Spearman gaps
   (e.g. MF employees vs own revenue r 0.36 / ρ 0.49) flag tails. Zero-inflation (EU share: 1,646 zeros in 2025;
   SEAP 1,110) needs "share with any" beside medians.
6. **Missing means zero** for payments and allocation lists; missing means "no network" for sewer/gas ratios. The
   mechanism must know per dataset whether absence is zero or unknown (it changes n from 1,838 to 3,178 for PNRR).
7. **Multi-year sums** for lumpy flows (ρ year-to-year 0.22 for subsidies, −0.12 for SEAP). Offer "sum of periods".
8. **Definition overlap warnings**: own revenue contains equalisation and the county fund; using it as a wealth
   control partly controls for redistribution itself. Catalogue-level "contains" relations would catch this.
9. **Series-break awareness**: 2018 and 2025 fiscal reshuffles, the 2023 EU-title shift, stale allocation lists
   (Saligny paid ≫ allocated in 433 UATs), provisional MF 2025. Warn when the two periods straddle a known break.
10. **Denominator check**: domicile vs resident population differs ≥20 % in 378 UATs; per-inhabitant comparisons
    involving emigration-heavy places should show both.
11. **Placebos**: formula money (equalisation) beside discretionary money (county fund, subsidies) made the political
    reading credible; the tool could suggest "compare with a formula-based line" for any money × civic pair.

---------------------------------------------------------------------------------------------------------------------

## 5. Data problems worth reporting

- Saligny allocation list (2022-11) is incomplete against payments: 433 UATs paid more than allocated, 68 > 2×, 4 paid
  with none listed (Salcia RO_153936 11.6 M lei, Șelimbăr, Poiana RO313, Tichilești RO221). `saligny_paid_share_of_allocation`
  up to 1,225 % (Vânători RO226, 2025), 640.7 % Oraș Aleșd RO_26699 (2026). Baldovinești RO_125677: 7.4 M allocated,
  92.7 M + 44.5 M + 22.0 M paid 2024–2026; the local budget confirms 100.0 M subsidies in 2024 (real money, so the
  allocation list, not the payment, is the gap).
- Moldovița RO_149539: total revenue −7,768,132 lei in 2018. Cătina RO_45959: expenditure −2,381 lei in 2018 and 2019
  (same value twice). Sâg RO_142612: own revenue −540,598 (2020). own_revenue_excl_income_tax < 0 in 14 UAT-years.
- own_revenue_share > 100 %: Oraș Negru Vodă RO_62397 118.7 %, Pielești RO_73629 118.5 % (2024).
- 2023–2025: own revenue − own revenue excl. IT ≠ IT shares + IT equalisation in 3,112/3,181 UATs (2023); the
  difference is the county fund (identity holds with it in 3,154/3,181 in 2024). The indicator name should say so.
- MF 2025 statements: employees −7.5 % nationally, negative in all 42 counties (Tulcea −18.8 %): likely incomplete
  filings; should carry a provisional flag. MF equity negative in 6,823 UAT-years (aggregate of seated firms; e.g.
  Municipiul Petroșani −9.7 bn lei 2025); mf_deferred_income negative for Timișoara (−3.6 bn, 2019) — sign conventions.
- SEAP 2025: 888 UATs with contracts in 2024 have none in 2025; Bucharest's share 20 % → 30 %. Check placement (MF's
  list is today's; a town hall's CUI change would drop it).
- Population by domicile vs resident 2021: Moșna RO_98202 2.57×, Municipiul Vaslui RO_161945 2.14×, Scânteia and
  Grajduri (Iași) 2.05× — likely registration artefacts; per-inhabitant money there is halved.
- No county-council party data: the "does money follow the council's party" question can only be proxied.

---------------------------------------------------------------------------------------------------------------------

## Summary (10 lines)

1. County councils' fund (2023–25): mayors of the county's majority party get ~26–36 % more per inhabitant, within county, in 29–32 of 41 counties; formula money shows no such premium.
2. State subsidies swing with the government: PSD mayors +27–39 % under PSD governments (2014–15, 2017–19), gap gone under PNL (2020–21), reversed by 2024–25; DiD +0.35 / −0.13 at the two switches.
3. PNDL II allocations (2018, PSD-led government): PSD mayors' places +55 % per inhabitant within county; Saligny (2022 coalition): no party gap.
4. PNRR-MDLPA paid 2025: PNL mayors' places ahead in 26 of 31 counties (b_PSD −0.35).
5. Programme money per inhabitant is a size formula (Saligny ∝ pop^0.41 in total); need (missing sewers, ageing, jobs) adds almost nothing; EU money follows capacity instead.
6. "Own revenue" includes equalisation and the county fund: ~47 % of the poorest tenth's "own revenue" (2024) is redistribution; it is a poor wealth control.
7. Election year 2024: small communes signed 5,261 SEAP contracts vs 2,511 (2023) and 2,630 (2025); capital share spikes only in 2016 and 2024, the post-election year usually dips.
8. Mayor's party kept more often where capital spending per inhabitant was higher (0.65 → 0.75 by quartile, 2024).
9. No sign that PNDL/capital/EU money raised later firm employment, own revenue or population (all b ≈ 0).
10. Data: stale Saligny allocation list (433 UATs overpaid, Baldovinești 21×), negative budget totals (Moldovița 2018), provisional-looking MF 2025, domicile/resident up to 2.6×.
