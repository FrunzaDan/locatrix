# Civic: research report (agent `civic`, 2026-12-17)

"FE" = within-county regression (county fixed effects), "t" its t-statistic; "ctrl" = log residents, share 65+
(census 2021), log own revenue per inhabitant (mean 2022–24), absent share, town/commune flag.
Never paired with justice indicators.

## 1. Nature of the data

**What exists.** 146 civic indicators, all AEP-based, all at lau (3,181 UATs) and nuts3 (42):
- Turnout = voters / permanent-list registered, per election type and year (25 election-rounds).
- Voters by 5 age bands × sex (count and share): 1–3 periods per dataset.
- Mayor's party (2012/16/20/24, categorical) and continuity (2016/20/24).
- MPs (`representation/RO.json`, not an indicator): counters only for 2020 and 2024; senators have no party at all.
- **There is no party vote share anywhere.** The "sovereigntist vote" can only be approximated by (a) the deputies'
  seat shares per county (values come in steps of 1/4…1/29, n = 42) and (b) AUR mayors 2024 (30 UATs).

**Denominator problem (the central fact of this area).** Registered = adults by domicile, which includes emigrants
and, near the Prut, Moldovan citizens holding a Romanian domicile. Registered per census resident: median 86.5 %,
77 UATs > 110 %, 11 > 150 % (max Moșna, Iași, 250 %). So "turnout" is depressed wherever people are away; see
finding 2.

**Turnout > 100 %.** 330 rows in 138 UATs. They are small places, concentrated in Olt, Teleorman, Mehedinți.
Mechanism: voters on supplementary lists (domicile elsewhere, or anywhere in the country for national ballots) over a
tiny permanent list.

**Series breaks / artefacts.**
- European 2009 covers 3,016 UATs only.
- `mayor_continuity` 2016 is mostly a label artefact (the 2014 USL/PDL mergers read as "another party").
- `absent_population_share` runs from −61 to +61 (negative = residents exceed domicile: suburbs, university towns).
- Same-day ballots disagree on the registered count: local vs European 2024 (same day) in 1,343 UATs.

**Redundant pairs.** Turnout = voters/registered (never pair voters with registered as a finding: r = 0.97);
registered vs resident_population r = 0.99 (size); European 2024 vs local 2024 turnout r = 0.99 (same day);
`res_per_dom` is the mirror of `absent_population_share`.

## 2. Findings (best first)

**F1. Referendum turnout follows the mayor's party line, in both directions, for three referendums.** (spice 3,
confidence high). 2012 PDL-mayor UATs −13.5 pp (0 % of 24 counties positive), USL +8.9; 2018 PSD +4.3; 2019 PSD
−4.0. Same day in 2019, PSD-mayor places refused the referendum ballot 5.6 pp more, in 40 of 40 counties (t 21).
On ordinary ballots the party effect is small. Ecological: it says places, not voters, and the mayor's party may
proxy the local party organisation rather than the mayor.

**F2. "Where many are away, turnout is low" is a denominator artefact; age is the real participation gradient.**
(spice 2, confidence high). lau, n ≈ 3,177. Turnout vs absent share is ρ −0.17…−0.46 in all 10 elections tested;
voters per **resident** adult vs absent share is ρ −0.08…+0.11. Share 65+ keeps a positive partial of +0.20…+0.47
on the per-resident measure. Three of the site's examples (`turnout-where-many-are-away`, `turnout-away-or-age-3d`,
`civic-two-rounds-and-the-diaspora`) read as if absence lowers participation; their caveats should say the lists
include the people away.

**F3. Who surged into the 2025 second round: working, Hungarian, Catholic places; not transfer-dependent or
PSD-mayor ones.** (spice 3, confidence high). lau, `r2_turnout@2025 − r1_turnout@2025`: ρ with employed share +0.47
(positive in **41/41** counties), transfers per inhabitant −0.36 (**0 of 41** counties positive). What it can't say:
who voted for whom (no vote shares).

**F4. Mehedinți (and the Olt–Dolj–Teleorman belt) has turnout no demography explains.** (spice 3, confidence
medium-high). County mean of lau residuals: parl 2024 Mehedinți +14.3 pp. The same belt holds most turnout > 100 %
rows.

**F5. Turnout > 100 % goes with contested mayoral races.** (spice 3, confidence medium). Of the 25 UATs above 100 %
at the 2024 locals, 16 changed the mayor's party (7 expected).

**F6. "Paper voters" on the Prut.** (spice 2, confidence high on the data, medium on the cause). Registered voters
per census resident reach 2–2.5× in Iași/Vaslui/Botoșani border communes (Moșna 250 %). Ask-and-point: domicile
registrations of people living across the border would produce this; the data can't name the cause.

**F7. County sovereigntist seats (AUR+SOS+POT deputies 2024): neither age nor education, but the migration region
— and the signal is weak once the Hungarian counties go.** (spice 3, confidence low-medium; coarse outcome). n 42:
born-abroad share ρ +0.48 (without Hungarian counties and Bucharest, n 34: +0.50); share 65+ ρ 0.00. OLS without
Hungarian counties: R² 0.16. On these data, "emigration vs age vs education" is not decidable at county level; UAT
vote shares are needed.

**F8. The annulled 2024 round and its 2025 rerun: an ecological trap.** (spice 2, confidence medium). County: change
in r1 turnout 2024→2025 vs AUR seat share ρ +0.53; lau: the same change correlates with nothing above |0.2|. A
county-level pattern that does not exist inside counties: keep it as a warning example, not a finding.

**F9. The 2018 "family" referendum and neo-protestant places: invisible raw, clear after age.** (spice 2,
confidence medium-high). lau: ρ neo-protestant share vs refe 2018 turnout +0.05; partial (age, size, wealth,
absent) +0.18. Suppression: neo-protestant places are younger and younger places vote less.

**F10. The local-over-national turnout gap is small-place, Orthodox, Romanian; and where the mayor's party changes.**
(spice 2, confidence high). lau, local 2024 − parliamentary 2024 (median +11.3 pp): size ρ −0.35 (37 of 41 counties
negative).

**F11. Incumbency doesn't follow money or size.** (spice 2, confidence high). Same party as in 2020: ≈ 68 % in every
own-revenue and size fifth. PSD-mayor share falls from the poorest to the richest fifth, but within county with size
held it vanishes (t +0.1): the PSD map is regional, not a money gradient.

**F12. The old vote where the young emigrate.** (spice 2, confidence medium-high). Over-representation of 65+ among
parl-2024 voters vs emigrants per 1,000: ρ +0.26, FE t +10.6.

**F13. Counties of the born-abroad have the lowest national turnout.** (spice 2, confidence medium). nuts3 n 42:
born-abroad share vs parl turnout 2024 ρ −0.70. lau ρ only −0.29: mostly a county/region effect.

**F14. AUR's 30 mayors (2024).** (spice 1, confidence low: n 30).

**F15. MPs' counters** are per person and coarse (2020/2024 only). Over 36 county pairs tested the largest is ρ
+0.44: at this many tests that is near chance. Not a finding.

## 3. Proposed site examples

Merged into `correlations.json` and `groups.json`.

## 4. What a general "what does the data show" mechanism needs (from this area)

1. **Differences between two indicators as an axis** (not % change of one): European − referendum turnout the same
   day (F1, t 21), r2 − r1 (F3), local − parliamentary (F10). Offer "X − Y in pp" and "X ÷ Y" when units match.
2. **Choosing the denominator**: voters ÷ registered vs voters ÷ resident adults flipped F2 from "absence lowers
   participation" to "absence only inflates the list". The mechanism should warn whenever a rate's denominator is
   by domicile and the other axis measures absence/emigration (shared-component artefact), and offer the
   alternative denominator.
3. **Shares from counts** for identity data (ethnicity, religion are published as counts only; counts correlate with
   size): a ratio builder (count ÷ its own total) is required to ask any identity question.
4. **Within-county fixed effects and county residuals**: F1 and F4 rest on "same county, similar place". The "same
   sign in k of m" chip needs ≥ 15 places per group to be stable at lau.
5. **Categorical × numeric with controls**: mayor's party needs county fixed effects and 2–5 numeric controls (the
   party effects survived 9 controls; the PSD-vs-money pattern of F11 vanished under one).
6. **Suppression and reversal warnings**: flag when |partial| > |raw| (neo-protestants 0.05 → 0.18, F9) and when the
   partial changes sign (transfers vs r2 turnout: raw +0.10, given r1 −0.22).
7. **Ecological-level warning**: compute the same pair at the level below; F8 is strong between counties (+0.53) and
   absent inside them. Show both whenever the lower level exists.
8. **Granularity and ties**: seat shares in steps of 1/4…1/29 — report the number of distinct values and warn when
   most values tie (the 2024 sovereigntist seat share has 17 distinct values in 42 counties).
9. **Small-number noise**: absolute turnout swings shrink with size; offer population weighting or a funnel view
   before ranking "biggest swings".
10. **Label-break detection**: a categorical "continuity" built on party names breaks on mergers/alliances (2016).
    Check transition matrices for mass label changes and warn.
11. **Stability across elections**: repeat a turnout finding across 3+ elections automatically (F2 holds in 10/10;
    F8 holds in none).
12. **Same-day consistency checks** as data-quality signals: registered counts and turnout of ballots held the same
    day should match (1,343 and 356 UATs don't; see §5).

## 5. Data problems to report

- No party vote shares at any level (blocks every anti-system/sovereigntist question at UAT).
- Turnout > 100 %: 330 rows / 138 UATs (repeaters Tătulești RO_129317 15×, Bărăști RO_125757 14×, Bara RO_155662
  10× incl. local 2020 205.2 %: 517 voters / 252 registered / 299 residents).
- Single-election spikes: Poroina Mare RO_113153 parl 2024 1,211 voters / 743 registered (163 %); Nicolae Titulescu
  RO_127714 parl 2024 1,258 / 914 (137.6 %) vs 683 European and 670 local the same year.
- Same day, different numbers: Tătaru RO_135681 registered 775 (local) vs 640 (European), European turnout 101.1 %;
  Malnaș RO_64504 registered 876 (European 2019) vs 646 (referendum 2019).
- Registered ≫ residents near the Prut: Moșna RO_98202 (Iași) 250 % (domicile 1,825 in 2012 → 6,905 in 2016).
- `mayor_continuity` 2016 counts USL→PSD/PNL and PDL→PNL as "another party" (1,530 of 2,444); document it or
  recode alliances.
- `representation/RO.json`: senators have no party; deputies 2016 have 41 empty parties and two spellings of PSD.
- European 2009 turnout covers 3,016 of 3,181 UATs.
