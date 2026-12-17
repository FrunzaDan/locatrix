# 14 — What the published data shows (relations wave research, 2026-12-17)

Nine research agents read every published value (scratch extract of `src/UI/public/data` on 2026-12-17: 2,156
indicators; counties n = 42, UATs n = 3,181) and tested correlations with the same statistics as the links step
(Spearman ρ, partial ρ, within-county signs, leave-one-out, earlier periods). The full reports, with methods, n,
periods and scripts' outputs, are in `14-what-the-data-shows/` (profile, people, money, civic, services, land,
identity, structure, time). This note is the owner's summary: **findings for the owner, not site text.** The site
only asks and points (ADR-0048 amendment); these findings fed the examples, the evidence ladder (ADR-0091) and the
Relations tab (ADR-0090). Places, never people: every finding is about places (ecological), never about any person.

## 1. The nature of the data (what any analysis must cope with)

- **Counts dominate and track population.** 1,564 of 2,156 indicators (73 %) are counts. Of county pairs with
  |ρ| ≥ 0.7, 95 % are count × count; controlling population removes more than half of ρ in 59 % of them (UATs: 78 %
  of a sample). Rate × rate pairs collapse on size in ~2 %. *(profile)*
- **Two hidden axes:** development/urban and age structure explain 41 % of the variation of county rates; holding
  them removes more than half of ρ in 62 % of strong rate pairs. Size + wealth explain a median 24 % (counties) / 12 %
  (UATs) of an indicator's rank variance; adding the ageing index is the largest single gain (34 % / 17 %); with age,
  the UAT links that vanish go from 6 to 15 of 65. *(profile, structure)* → **age becomes the third control.**
- **Skew:** 66 % of UAT indicators have skew > 10, 31 % are at least half zeros, 43 % have max/median > 100;
  |Pearson − Spearman| > 0.2 in a third of UAT pairs. Bucharest is the maximum of 46 % of county indicators. → ranks
  by default, log axes, "one place" check.
- **Redundancy:** 980 of 1,861 county indicators have a near-copy at |ρ| ≥ 0.95 (the 126 voters-by-age-and-sex
  indicators are one dimension; European and local turnout 2024 are ρ 0.99, one polling day). → fold near-copies.
- **Shared denominators manufacture ρ.** Two per-inhabitant amounts correlate through the population alone:
  PNDL × Saligny per inhabitant ρ 0.44 against 0.48 expected from the populations with numerators shuffled; APIA
  hectares × Saligny per head 0.46 vs 0.49. Beds × food units per 1,000 passes (0.70 vs 0.01). *(land)* → the
  ladder's denominator check.
- **Paper population.** Population by domicile counts people who live elsewhere: 2.24 M of the 3.09 M gap to the
  census is in the 103 municipalities; Vaslui city 149k registered vs 63k residents, Moșna (Iași) 2.6×. Every
  per-inhabitant value there is deflated. *(people, time, identity)* → register ÷ census ratio in relations and as a
  dataset.
- **Stability:** strong county correlations were weak five years earlier in 3.5 % of cases (15 % at ten years; 2.3 %
  flipped); flips come from age cohorts, coincidences or source changes. *(time)*
- **Series breaks:** 297 year-to-year steps of 2× or more (budgets above all: 2018 and 2025 fiscal reshuffles); the
  Eurostat 2022 population rebase; municipality splits read as population loss. *(profile, time, money)*

## 2. Findings worth knowing (strongest first; each survived controls and within-county checks)

**Money and politics** *(money; within county, size held, county-clustered errors)*
- County councils' fund 2023–25: mayors of the county's most common mayoral party get ~26–36 % more per inhabitant
  (29–32 of 41 counties); formula money (VAT, income-tax equalisation) shows no such premium. ("County's party" is a
  proxy: no county-council party data is published.)
- State subsidies swing with the government: PSD mayors' places +27–39 % under PSD governments, ~0 in 2021–22,
  negative by 2025; the change at a change of government +0.35 log points (2014–15), placebo +0.04.
- PNDL II (Oct 2018 list): PSD mayors' places ~+55 % per inhabitant; Saligny (2022 coalition): no party gap.
  PNRR (development ministry, 2025): PNL mayors' places ahead in 26 of 31 counties (may be capacity to win calls).
- Hungarian-majority places got ~709 lei less Saligny money per inhabitant (32 of 41 counties), unchanged by the
  mayor's party. *(identity)*
- Programme money per inhabitant is a size formula, not need (Saligny grows with population^0.29–0.41; missing sewers,
  ageing, low employment add almost nothing). For the poorest tenth, ~47 % of "own revenue" is redistribution —
  a weaker wealth control than assumed.
- Election years: communes under 5,000 signed 5,261 procurement contracts in 2024 vs ~2,500 in 2023 and 2025.
- No measurable later effect of PNDL, capital spending or EU money on firms, jobs or population (|r| ≤ 0.02 over
  lags −3…+3, ~50k place-years). *(money, time)*

**Elections** *(civic, time)*
- Referendum turnout follows the mayor's party both ways: 2012 PDL-mayor communes −13.5 pp vs similar places of
  their county (0 of 24 counties higher); 26 May 2019, PSD-mayor places skipped the referendum ballot 5.6 pp more than
  the European one (40 of 40 counties, t 21).
- Residence registrations jump in local-election years (+21 % 2016, +46 % 2020, +35 % 2024) and the places with the
  biggest jump have the highest local turnout (partial ρ +0.39/+0.56/+0.48, 40–41 of 41 counties); placebo years
  ≈ −0.05. Likely behind many turnout > 100 % rows (Bara 2020: ~970 registrations per 1,000, turnout 205 %). 16 of 25
  UATs above 100 % at the 2024 locals changed the mayor's party (≈ 7 expected).
- Turnout and emigration: published turnout falls with emigration more each election (counties −0.55 → −0.64 →
  −0.81, 2016–2024, surviving size and wealth), but electoral lists count people living abroad; counted per resident
  adult, the emigration effect is ≈ 0 in 10 of 10 elections and the 65+ share remains. **Open:** mostly denominator.
- No party vote shares are published: the anti-system vote can only be proxied (county seats, 30 AUR mayors).

**Health, education, safety** *(services, identity, people)*
- Distance to hospital × deaths per 100k: ρ 0.28 raw, 0.58 holding the 75+ share (remote counties are younger), in
  every year 2012–2025 and at UAT level (40 of 41 counties).
- Cause-of-death coding is a county habit (endocrine deaths 0.0 in Mehedinți vs 60.8 in Dâmbovița, ranks repeat at
  ρ 0.92–0.97); Iași 2025 causes jump (neoplasms 241.6 → 35.2 per 100k).
- School network ignores pupil decline: 1,398 UATs lost > 30 % of pupils 2012–2025, 122 of them lost a school unit.
- Ilfov has the lowest baccalaureate pass rate of all counties in 11 of 13 years; its richest suburban communes post
  some of the lowest national-evaluation grades.
- Places with larger Roma shares: infant deaths 5.07 → 8.79 per 1,000 births (pooled 2015–25, < 1 % vs ≥ 20 %);
  exam gap against same-county neighbours widened from −8.4 pp (2015) to −22.8 pp (2026); family-doctor practices
  lower (62 % below neighbours); transfers per inhabitant neutral but −4,836 lei per child. Not promoted on the site
  without the state's side (services, money) in view (identity's "do not promote" list).

**Places and land** *(people, land, time)*
- The ageing frontier moved into cities: 65+ share in municipalities 10.1 → 20.5 % (2002–2026), communes flat.
- No remittance housing boom: dwelling growth minus population growth is unrelated to emigration (ρ −0.02).
- Fertility follows community, not money (births per 1,000 aged 20–39 × Roma share +0.38, × Pentecostal share +0.33;
  own revenue −0.05).
- Through the denominator, shrinking places look richer per head (own revenue ρ −0.20) while their totals grow less.
- No GDP convergence once Bucharest and Ilfov are out; Bucharest 3.28× → 3.94× the median county. Own revenue per
  inhabitant converges strongly (P90/P10 5.4× → 2.3×), the 2025 step being Bucharest's income-tax share cut.
- Heat rises fastest on the plains (change in hot days × arable share +0.66); hot days × ageing is +0.12 across
  counties but −0.18 within them (Simpson's paradox).
- Pandemic: deaths +14 % (2020), +28 % (2021) vs 2015–19, then −6 to −9 % a year; within counties denser places
  were hit harder (ρ +0.21, 37 of 41).

## 3. Data problems found (sent to the build report by agent E where a check can hold them)

Cadastre registered share > 100 % (213 UATs; Pișchia 4,124.6 %); sewer ÷ water network > 100 % (301; Lupac
3,025 %); negative budget totals (Moldovița 2018 revenue −7.8 M lei); Saligny paid > allocated (433 UATs; the
allocation list predates later money); census identity cells confidential, not zero (688 UATs miss
`ethnicity_unknown`); one ballot day with two registered counts (1,343 UATs, locals vs European 2024); 2016 mayor
continuity mostly party renames (1,530 of 2,444 "another party"); MF 2025 statements provisional (employees −7.5 %
in all 42 counties); Vâlcea 2025 deaths +41 %; Dolj teachers 2025–26 drop; Moșna exists in Iași and Sibiu.

## 4. What the general mechanism needed (→ ADR-0090/0091/0092)

Checks that changed conclusions, in order of how often: size control (counts), age control, within-county signs,
rank vs linear, shared denominator, domicile vs residents, one place (Bucharest/Ilfov), near-copies, stability over
years, chance among many pairs. Transformations: difference and ratio of two indicators (two ballots of one day;
registered per resident), shares of a census total, change on both axes (`xFrom`), category × number with matched
neighbours (same county and size fifth).
