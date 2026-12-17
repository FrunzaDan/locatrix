# Identity (ethnicity, mother tongue, religion) × the rest — research report (agent `identity`)

Scope: census 2021 identity tables (`sensitivity: identity`) against money, services, health, education, civic and
demography. Justice indicators were never loaded or computed (`lx.forbidden`).
Shares = count ÷ the same table's total (census residents), never ÷ domicile population. `fe` = partial Spearman with
county fixed effects and controls size + wealth. **Matched** = each UAT with share ≥ T against the median of UATs with
share < T/4 in the same county, population fifth and urban/rural status.

## 1. Nature of the data

- **Counts only.** Divided by population **by domicile**, shares are understated by > 10 % in 1,063 UATs.
- Small minorities are zero in 85–98 % of UATs and sit in 1–3 counties each: **as X variables they are regional
  dummies.**
- **"Information not available"**: the three "unknown" columns are one variable (r 0.994–1.000) — records with no
  census answers at all, not people who "refused" one question.
- **Suppression** (§5): a missing cell is *not* zero. Every Roma result was rerun with the upper bound (gap assigned
  to Roma) and did not change beyond the second decimal.
- Romani mother tongue vs Roma ethnicity only r = 0.67 — language is not a proxy for the declared ethnicity.

## 2. Findings (best first)

**F1. "Undeclared ethnicity" is a paper-population signal, not refusal.** (spice 3, high) vs registered voters per
census adult fe 0.555, w 41/41; vs absent share fe 0.475. Prut-border "paper towns" (Moșna, Municipiul Vaslui) and
Ilfov suburbs. Ecological limit: says nothing about why any person has no answer.

**F2. Infant deaths rise with the Roma share, pooled over eleven years.** (spice 3, high) Pooled 2015–2025: 5.07 per
1,000 live births (< 1 % Roma) → 8.79 (≥ 20 %); fe 0.14. Single-year values are useless.

**F3. The exam gap in places with more Roma residents widened every round 2015 → 2026.** (spice 3, high) Matched
−8.4 pp (2015) → −22.8 pp (2026). Exam data is by school location; sorting could produce part of it. See §3: must not
be a standalone example.

**F4. The state pays the same per inhabitant, so far less per child.** (spice 3, high) Transfers per inhabitant
neutral (+108 lei, 52 % above) but per child −4,836 lei (71 % below). Ecological limit: money per place, not per
family.

**F5. Services: thinner, but less than the stereotype — and one is a denominator artefact.** (spice 2, medium) Water
network per 1,000 inhabitants lower, **but per km² of territory no gap**. Hospital distance: not robust, do not use.

**F6. Hungarian-majority places: high for Parliament, low for their own mayor.** (spice 3, high) Parliamentary 2024
minus presidential r1 2025 turnout matched +12.0 pp, 94 % above, while rank FE gives 0.02 (zero-inflated X, §4).

**F7. The 2018 "family" referendum stopped at the Hungarian language border.** (spice 2, high) Medians 11.5 %
(hu ≥ 50 %) vs 25.0 % (hu < 1 %).

**F8. Saligny money per inhabitant is lower in Hungarian-majority places, and the mayor's party doesn't explain it.**
(spice 3, medium) fe −0.12, w 32/41; matched −709 lei; PSD-mayor control leaves it unchanged.

**F9. Pentecostal places have more births — and it is not just the Roma overlap.** (spice 2, high) fe 0.13–0.23 with
Roma held fixed or excluded; Baptist and Adventist show nothing.

**F10. "Orthodox places keep their people" is an artefact of the unknown in the denominator.** (spice 1, high)
Orthodox share × absent share fe −0.26 → −0.04 as a share of those who declared a religion.

**F11. Roma by ethnicity ≠ Romani speakers.** (spice 1, high) Romani/Roma ratio 0.00–0.88 by county.

**F12. Crowding and work: within-county, not national (Simpson).** (spice 2, high) Employed share: national ρ 0.03
but **39 of 41 counties negative**. (Listed for the mechanism; see §3 for why not to promote.)

**F13. County level: Hungarian share ⇒ smaller classes, more sewers — a Transylvania effect.** (spice 1, medium)

**F14. County level: Roma share and mother's age at birth.** ρ −0.76. See §3.

**F15. Things that are NOT there (useful negatives).** Roma share vs transfers/inh, SEAP money/inh, cadastre
coverage, emigrants, absent share: all |fe| ≤ 0.11.

## 3. Proposed site examples

**Pairs the site should NOT promote as examples (allowed, but harmful or misleading as a featured view):**
1. Roma share × exam results / bac on their own (F3). Reads as "Roma pupils fail"; the data is by school location and
   sorting between schools is invisible. Only inside a 3D with money per pupil.
2. Roma share × social assistance, county VMG beneficiaries, "supported by other persons", homemakers, employed share
   (F12). Welfare-dependency stereotype; the categories are self-declared and the budget lines mix heating aid and
   personal assistants for the disabled.
3. Roma share × births, child share, mean age at childbirth (F14) — demographic-threat tropes. Use the child share
   only as the need denominator.
4. Roma share × cadastre coverage / building permits — "illegal settlements" framing (and nothing is there: fe 0.08).
5. Roma share × local-vs-national turnout gap: feeds vote-buying claims that the data cannot test.
6. Pentecostal share × births without the Roma share in view (the two overlap, ρ 0.37) — becomes an ethnic proxy.
7. Any small-minority share (Turkish, Tatar, Lipovan, Serbian, Ukrainian, German, Muslim, Old-Rite) × anything: zero
   in 85–98 % of UATs, 1–3 counties carry everything → the chart shows a region and names a group.
8. "Information not available" × civic or money as if it were a group of people (it is a records artefact, F1).
9. Romani mother tongue as a stand-in for the Roma population (F11): it is a language count.

## 4. What a general "what does the data show" mechanism needs (from cases here)

1. **A "share of total" transform for count indicators** that have a total column in the same dataset: count ÷ own
   total, period-matched. The denominator must be the table's own total — dividing by domicile population
   understates the share by > 10 % in 1,063 UATs.
2. **"Share of those who answered"** as a second option, and a warning when an X correlates with the
   "not available" column: Orthodox share × absent population fe −0.26 → −0.04 when unknowns are removed (F10).
3. **Suppression awareness**: missing ≠ 0. Compute gap = total − Σ published columns; show "n places with hidden
   cells" and run the reading twice (missing as 0, missing as the whole gap).
4. **Matched comparison as a reading**: "places with X ≥ T vs places with little X in the same county, same size fifth,
   same urban/rural: median difference, share above/below". It recovered effects the rank statistics hid: Hungarian
   parliament–president gap fe 0.02 vs matched +12 pp (94 % above). Cause: zero-inflated X makes ranks mostly ties
   and counties without the group add pure noise to FE.
5. **Concentration warning on X**: share of zeros and share of the national total held by the top 3 parents. Above
   ~80 % zeros or ~70 % in ≤ 3 counties, say "this compares regions".
6. **Alternative denominators from the concept registry**: per inhabitant, per child 0–14, per pupil, per km², per
   census resident. The same data told opposite stories: transfers per inhabitant neutral vs per child −4,836 lei;
   water network per 1,000 lower vs per km² no gap.
7. **Pool rare events over years** (Σ numerators ÷ Σ denominators): single-year infant mortality is 0 in 77 % of
   place-years; pooled 2015–2025 shows a clean gradient (F2).
8. **Same pair across every period** as a small strip: exam gap widened 2015 → 2026; Hungarian education spend per
   pupil only differs in 2025 → unstable, not a finding.
9. **Promote the paradox chip to a sentence when national and within-county signs differ**: Roma × employed share
   national ρ +0.03, 39/41 counties negative (F12).
10. **Redundancy detection** (|r| > 0.98 between two indicators: Hungarian ethnicity/mother tongue 0.995; the three
    "unknown" columns 0.994–1.000) so they are not offered as discoveries.
11. **Denominator health flag per place**: census residents ÷ domicile population < 0.75 (90 UATs; Moșna 0.39,
    Vaslui 0.47) → per-inhabitant values there are halved by paper population; offer the census denominator or
    exclude, and say so on the chart (F1).
12. **State-side first for identity X**: when X is identity, the example picker should propose what the state
    provides (money per inhabitant/child/pupil, doctors, networks, distances) before outcomes, and refuse the §3 list.
13. **Influence and non-robust contrasts**: hospital distance looked like +1.7 km (matched) but fe 0.006 and 17/41 —
    show both readings side by side and call a disagreement "not robust".

## 5. Data problems worth reporting

- **Census identity suppression is not surfaced** (`ro-census-2021-{ethnicity,mother-tongue,religion}`): Σ columns <
  total in 2,340 / 2,484 / 2,996 UATs; `ethnicity_unknown` missing in 688 UATs. Largest hidden shares: Scânteia
  RO_98916 (Iași) 1,733 of 5,505 (other + unknown hidden), Moșna RO_98202 (Iași) 763 of 2,421 (Roma + unknown).
  Lau vs county totals: unknown 2,346,448 vs 2,484,926; Roma 568,318 vs 569,477. Suggest a build-report line per
  dataset ("n places with confidential cells, persons hidden") and a per-place flag.
- **Domicile-population jumps (paper population)** feeding every per-inhabitant denominator: Municipiul Vaslui
  (RO216) domicile 74,517 (2012) → 134,637 (2021) vs 63,035 census residents; Moșna RO_98202 1,825 → 6,232 vs 2,421.
  Not an error in the pipeline, but a reason to flag these places' per-inhabitant values and turnouts.
