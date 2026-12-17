# money: economy and public money against everything else

Agent `money`, 2026-12-17. "Money by mayor's party" (findings 1–4, 9): UAT level, y = log(1 + lei per inhabitant),
county fixed effects, controls for size/town/age; a coefficient b reads as "×exp(b)" against PNL mayors in the same
county. Party = the label at election; mid-term switching is not followed, which biases every gap toward zero.

## 1. Nature of the data

- **"Own revenue" is not own.** It includes income-tax *equalisation* and, from 2023, the county council's fund (2024:
  ~47 % of the poorest tenth's "own revenue" is redistribution). Use `own_revenue_excl_income_tax_per_capita` as the
  capacity measure.
- **Fiscal series breaks**: 2018 and 2025 reshuffles (equalisation moved from VAT to income tax in 2025: much of the
  +23 % own revenue is relabelling). Many revenue lines change meaning or id with the form: never chain those.
- **"Capital expenditure" is title 71 only**: EU and PNRR projects are separate titles, so a falling capital share can
  be a shift of investment to the EU title (2023).
- Per inhabitant uses **population by domicile**, which includes emigrants: money per *resident* in such places is up
  to 2× the published figure.
- **The Saligny allocation list is stale** (Nov 2022): 433 paid UATs were paid more than allocated, so
  `saligny_paid_share_of_allocation` is not a "share" for those places.
- Payments datasets list only paid UATs: a missing UAT means 0, not "no data". Allocations: missing = not on the list.
- **Procurement (SEAP)** is extremely lumpy per inhabitant: ρ(2023, 2024) = −0.12.
- **Firms** — seat ≠ activity. 2025 statements look incomplete or provisional.
- No county-council party data exists; "the county's party" is proxied by the party with most mayors in the county.

## 2. Findings (best first)

**F1. County councils' discretionary fund goes more to mayors of the county's majority party.** Spice 3, confidence
high (proxy caveat). About +26–36 % per inhabitant, 2023–2025, in 29–32 of 41 counties; formula money (equalisation)
shows no such premium.

**F2. State subsidies to town halls swing with the party in government.** Spice 3, confidence high. PSD − PNL gap
positive under PSD governments, gone under PNL, reversed by 2024–25; difference-in-differences +0.352 / −0.125 at the
two switches, placebo +0.035.

**F3. PNDL II (allocated under the PSD-led government, list Oct 2018) favoured PSD mayors; Saligny (2022 coalition)
shows no party gap.** Spice 3, confidence high for PNDL II. b_PSD = +0.440 (≈ +55 %).

**F4. PNRR money (MDLPA) is paid more to PNL mayors' places.** Spice 3, confidence medium (competitive calls =
capacity could matter). County sign PNL > PSD in 26 of 31 counties (2025).

**F5. Programme money per inhabitant is a size formula, not a need formula.** Spice 2, confidence high. Need variables
add almost nothing once size is in.

**F6. EU money follows capacity; national money follows smallness.** Spice 2, confidence high.

**F7. Election-year bump: town halls sign contracts in 2024.** Spice 2, confidence medium. 2024 coincides with the
Saligny/PNRR ramp, so timing ≠ intent.

**F8. Mayors' parties are re-elected more where more money was spent in the mandate.** Spice 2, confidence medium.
Reverse causality is not excluded.

**F9. UDMR mayors' places get less programme money than PNL mayors in the same county.** Spice 2, confidence medium
(n ~200, few counties).

**F10. Public investment did not show up in later jobs, own revenue or population.** Spice 2, confidence medium. All
b ≈ 0.

**F11. Money–turnout links are mostly size.** Spice 1, confidence high. Density is the wrong size control for
per-inhabitant money (population is).

**F12. Subsidies are lumpy: last year's winners are not this year's.** Spice 1, confidence high. Use multi-year sums.

**F13. Firm employees fill the town hall's own coffers.** Spice 1, confidence high. ρ +0.49.

**F14. Counties with more minimum-income beneficiaries get more state subsidies.** Spice 1, nuts3, ρ = +0.43.

**F15. Loss-making is persistent and rising.** Spice 1.

## 3. Proposed site examples

## 4. What a general "what does the data show" mechanism needs (from cases here)

1. **The right size control per pair.** Per-inhabitant money is driven by *population* (fixed-cost projects), not
   density. With density as "size", Saligny vs local turnout kept partial +0.33; with log population + county it fell
   to ~+0.007/pp (F11). Rule: if either axis is "per inhabitant" of a lump-sum flow, control log population (and show
   it).
2. **Within-parent (county fixed effects) as a default lens** for lau, and sign agreement across parents. The party
   gaps exist only within county (PSD and PNL dominate different regions).
3. **Derived categories**: "mayor's party = the county's dominant party" (F1); "same party as the national government
   in year t" (F2). A grouping builder that compares a place's category with its parent's modal category, or with a
   per-year lookup (government by year, from cited config), would expose both.
4. **Change views / DiD**: the strongest evidence was the change of a place's value when the government changed,
   against a placebo period (F2). Offer "Δ between two periods" and "group gap per year" — a single year hid the swing.
5. **Log or rank by default for money**: per-capita money spans 5 orders of magnitude; Pearson vs Spearman gaps
   (e.g. MF employees vs own revenue r 0.36 / ρ 0.49) flag tails. Zero-inflation needs "share with any" beside medians.
6. **Missing means zero** for payments and allocation lists; missing means "no network" for sewer/gas ratios. The
   mechanism must know per dataset whether absence is zero or unknown (it changes n from 1,838 to 3,178 for PNRR).
7. **Multi-year sums** for lumpy flows (ρ year-to-year 0.22 for subsidies, −0.12 for SEAP). Offer "sum of periods".
8. **Definition overlap warnings**: own revenue contains equalisation and the county fund; using it as a wealth
   control partly controls for redistribution itself. Catalogue-level "contains" relations would catch this.
9. **Series-break awareness**: 2018 and 2025 fiscal reshuffles, the 2023 EU-title shift, stale allocation lists,
   provisional MF 2025. Warn when the two periods straddle a known break.
10. **Denominator check**: domicile vs resident population differs ≥20 % in 378 UATs; per-inhabitant comparisons
    involving emigration-heavy places should show both.
11. **Placebos**: formula money (equalisation) beside discretionary money (county fund, subsidies) made the political
    reading credible; the tool could suggest "compare with a formula-based line" for any money × civic pair.

## 5. Data problems worth reporting

- Saligny allocation list (2022-11) is incomplete against payments: 433 UATs paid more than allocated, 68 > 2×, 4 paid
  with none listed. Baldovinești RO_125677: 7.4 M allocated, 92.7 M + 44.5 M + 22.0 M paid 2024–2026; the local budget
  confirms 100.0 M subsidies in 2024 (real money, so the allocation list, not the payment, is the gap).
- Moldovița RO_149539: total revenue −7,768,132 lei in 2018. Cătina RO_45959: expenditure −2,381 lei in 2018 and 2019
  (same value twice). Sâg RO_142612: own revenue −540,598 (2020). own_revenue_excl_income_tax < 0 in 14 UAT-years.
- own_revenue_share > 100 %: Oraș Negru Vodă RO_62397 118.7 %, Pielești RO_73629 118.5 % (2024).
- 2023–2025: own revenue − own revenue excl. IT includes the county fund. The indicator name should say so.
- MF 2025 statements: employees −7.5 % nationally, negative in all 42 counties: likely incomplete filings; should carry
  a provisional flag.
- No county-council party data: the "does money follow the council's party" question can only be proxied.
