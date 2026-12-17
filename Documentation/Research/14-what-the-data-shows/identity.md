# Identity (ethnicity, mother tongue, religion) × the rest — research report (agent `identity`)

Scope: census 2021 identity tables (72 count indicators, `sensitivity: identity`) against money, services, health,
education, civic and demography. Justice indicators were never loaded or computed (`lx.forbidden`). Scripts and
intermediate files: `/private/tmp/claude-501/s/948579416433/scratchpad/research/identity/` (`derive.py`, `st.py`,
`scan.py`, `matched_run.py`, `a_infant.py` … `l_verify.py`, `scan.tsv`).

Methods used everywhere below (so each finding can be short):
- Shares = count ÷ the same table's total (census residents, 1 Dec 2021), never ÷ domicile population.
- `fe` = partial Spearman with county fixed effects (ranks demeaned within county) and controls size (population
  density 2026) + wealth (own revenue per inhabitant 2025). `prho` = same controls without county FE.
  `w k/m` = counties (≥ 8 UATs) whose within-county Pearson r has the same sign as the national ρ.
- **Matched** = each UAT with share ≥ T compared with the median of the UATs with share < T/4 **in the same county,
  same population fifth and same urban/rural status** (cells with ≥ 3 comparators). Reported: n high / n comparators,
  median difference, share of high places above / below their comparators. This was the most informative reading.
- lau n = 3,181 unless stated; national pooled rates = Σ numerators ÷ Σ denominators.

## 1. Nature of the data

**Counts only.** Every identity indicator is `persons`, `aggregation: sum` (ethnicity 24 columns, mother tongue 24,
religion 24, incl. `_total` and `_unknown`). No share/ratio dataset exists, so:
- the correlation tab can only plot raw counts (= population size), and the build's link finder lists no identity
  pair at all (`links_found.tsv` has none); none of the 155 site examples uses an identity indicator;
- the per-capita value view (Explore/Groups) would divide by a population concept; for 2021 that is fine only if the
  census resident population is picked (ethnicity_total = census resident population in all 3,181 UATs, checked;
  the three tables' totals agree everywhere). Divided by population **by domicile**, shares are understated by
  > 10 % in 1,063 UATs and > 25 % in 90 (census/domicile 2021 ratio: median 0.93, 1st pct 0.70, min 0.39 Moșna
  RO213 Iași; Municipiul Vaslui 0.47; max 1.61 Berceni, Ilfov).

**Distributions (share of residents, lau 2021).** Romanian median 89.2 %. Roma: median 0.37 %, p90 12.7 %, p99 38 %,
max 82.5 % (Bărbulești, Ialomița); 1,263 UATs at 0 or suppressed; ≥ 10 % in 413 UATs, ≥ 20 % in 167, ≥ 50 % in 11.
National 2.98 % (568,318 of 19,053,815). Hungarian: 0 in 2,132 UATs, ≥ 50 % in 183; national 5.25 %. All other
minorities are zero in 85–98 % of UATs and sit in 1–3 counties each (Turkish/Tatar Constanța–Tulcea, Lipovan Tulcea,
Serbian Timiș–Caraș, Ukrainian Maramureș–Suceava–Tulcea): **as X variables they are regional dummies.**
Religion: Orthodox median 86.7 %; Pentecostal median 0.28 %, max 77.6 %; "no religion/atheist/agnostic" ≤ 0.54 % at
p90 (tiny, urban). Neo-protestant (Pentecostal + Baptist + Adventist + Gospel + Evangelical) national 3.22 %.

**"Information not available" (undeclared).** National 12.3 % published at lau (2,346,448), 13.0 % at county level
(2,484,926): 138 k unknowns are hidden by lau suppression (below). Median UAT 7.3 %, urban median 12.3 % vs rural
6.9 %; Bucharest 25.6 %, Ilfov county 18.0 %, Iași 17.6 %, Timiș 17.0 %; lowest Covasna 7.0 %, Harghita 7.2 %.
Only 19.5 % of its UAT variance is between counties. **The three "unknown" columns are one variable**: ethnicity vs
mother tongue unknown r = 1.000, vs religion unknown r = 0.994 — the same people, i.e. records with no census answers
at all (filled from administrative sources), not people who "refused" one question.

**Suppression (major defect, see §5).** INS writes `*` for confidential cells; the pipeline (correctly) leaves them
out, so a missing cell is *not* zero (zeros are published as 0: Roma 937 zeros vs 326 missing). Σ(columns) < total in
2,340 of 3,181 UATs (ethnicity), 2,484 (mother tongue), 2,996 (religion). Pattern = secondary suppression: one small
cell plus one other, almost always `unknown` (688 UATs lack ethnicity_unknown). The hidden mass is usually tiny
(median 0.1 % of residents) but > 5 % in 499 UATs and > 10 % in 110, up to 31.5 % (Scânteia RO213: 1,733 of 5,505;
Moșna RO213: 763 of 2,421, Roma and unknown both hidden). Where Roma is the hidden cell and the gap is > 5 %
(56 UATs) the Roma share is not identifiable; every Roma result below was rerun with the upper bound
(gap assigned to Roma) and did not change beyond the second decimal.

**Redundant pairs.** mother_tongue_hungarian vs ethnicity_hungarian r = 0.995 (lau); Romani mother tongue vs Roma
ethnicity only r = 0.67 (median Romani/Roma ratio 0.08 in the 413 UATs with ≥ 10 % Roma) — language is not a proxy
for the declared ethnicity (see F11).

## 2. Findings (best first)

**F1. "Undeclared ethnicity" is a paper-population signal, not refusal.** (spice 3, confidence high)
`eth unknown share` (2021, suppression-corrected) vs registered voters (local 2024) per census adult 15+:
n 3,180, r 0.52, ρ 0.54, prho 0.52, fe 0.555, w 41/41. vs `ro-absent-population-share` 2021: r 0.38, ρ 0.45,
prho 0.47, fe 0.475, w 41/41. Controlling the register ratio removes the absent-share link (fe −0.009); the reverse
keeps fe 0.33. Also born-abroad share fe 0.28 (39/41), emigrants/1000 fe 0.18 (39/41), urban fe 0.26.
Explanations tested: size/urban explains part (log population fe 0.29) but not the register link. Two mechanisms show
up in the top places: (a) **Prut-border "paper towns"** — Moșna (Iași): domicile population 1,825 (2012) → 6,232
(2021), census 2,421, registered voters 6,223 = 3.96 × census adults, unknown 31.5 %; Scânteia: 4,911 → 11,283
domicile, 5,505 census, 3.3 ×; Grajduri 2,498 → 7,562; **Municipiul Vaslui 74,517 (2012) → 134,637 (2021) domicile,
63,035 census residents, registered voters 64,376 → 131,709**, unknown 30 %. (Why domiciles jumped is not in the
data; citizenship-related registrations are a hypothesis to check, not a finding.) (b) fast-growing Ilfov suburbs
(Voluntari 27 %, Ștefăneștii de Jos 30 %, Jilava 26 %) with *negative* absent shares (more residents than domiciles).
Țăndărei town tops the list (42.5 %; absent 29 %). Stable: single census. Ecological limit: says nothing about why any
person has no answer.

**F2. Infant deaths rise with the Roma share, pooled over eleven years.** (spice 3, high)
Pooled 2015–2025 (Σ deaths ÷ Σ births, from `ro-infant-mortality-uat` × `ro-vital-rates-uat` × domicile population):
UATs < 1 % Roma 5.07 per 1,000 live births (1,863 UATs, 1.21 M births); 1–5 % 5.91; 5–10 % 7.60; 10–20 % 8.63;
≥ 20 % 8.79 (167 UATs, 97 k births). Rural only: 6.52 → 8.91. Continuous: n 3,173, r 0.10, ρ 0.13, prho 0.15,
fe 0.14, w 31/41. Matched ≥ 20 %: 155/954, median +2.1, 67 % above / 32 % below. Adding employed share,
hospital distance and GP practices as controls leaves fe at 0.13–0.14 (none of them explains it). Single-year values
are useless (27,043 of 34,931 place-years are 0). County level (2025, n 42) ρ 0.29, prho 0.25 — weak.

**F3. The exam gap in places with more Roma residents widened every round 2015 → 2026.** (spice 3, high)
`ro-national-evaluation/en_share_average_5` vs Roma share, matched ≥ 20 %: 2015 −8.4 pp (65 % below), 2018 −16.6,
2021 −18.6, 2024 −21.7, 2026 −22.8 pp (81 % below, n 116/666); fe −0.08 → −0.22; w 29/41 → 39/41. Not explained by
enrolment: pupils per school-age child no different (matched +0.01, 53/47). Exam data is by school location; pupils
commuting to town schools (sorting) could produce part of it — not testable here. See §3 on why this must not be a
standalone example.

**F4. The state pays the same per inhabitant, so far less per child.** (spice 3, high)
Roma ≥ 20 % matched (155/957): transfers per inhabitant 2025 +108 lei (52 % above — neutral; continuous fe −0.05,
stable 2008–2025, always |fe| ≤ 0.10); VAT shares +45 lei (57 %); subsidies −0.07. But share 0–14 +6.0 pp (97 %
above), live births +3.8/1,000 (88 %), ageing index −69 (94 % below), so transfers per child (computed) −4,836 lei
(71 % below; Roma ≥ 10 %: −3,975, 67 %). Own revenue −222 lei/inh (72 % below) — a poorer local tax base.
Education units per 1,000 children (computed) −3.0 (75 % below). Local education spend per pupil: median −643 lei
(58 % below) but the mean is +194 (skewed) and fe −0.06 — weak. Ecological limit: money per place, not per family.

**F5. Services: thinner, but less than the stereotype — and one is a denominator artefact.** (spice 2, medium)
Roma ≥ 20 % matched: family-doctor practices per 10k −0.48 (62 % below; fe −0.04, w 35/41 negative, stable sign
2010–2025), pharmacies per 10k −0.22 (56 % below vs 28 % above), no sewer network more often (37 % vs 14 %).
Water network km per 1,000 inhabitants −0.96 (64 % below; w 36/41; gap was about 0 in 2000–2005 (−0.13, +0.25) and −0.96 by 2025),
**but per km² of territory no gap** (−0.07, fe −0.04, w 16/41) and "has a network" no gap: the same network serves
more people (younger, larger households), it is not shorter. Hospital distance: matched +1.7 km (63 %) but continuous
fe 0.006 (w 17/41) — not robust, do not use.

**F6. Hungarian-majority places: high for Parliament, low for their own mayor.** (spice 3, high)
Hungarian ≥ 50 % matched (78/287): parliamentary 2024 minus presidential r1 2025 turnout +12.0 pp, 94 % above.
Within every mixed county ρ(hu share, gap): Satu Mare 0.86, Covasna 0.74, Harghita 0.52, Bihor 0.49, Sălaj 0.47.
Medians (hu ≥ 50 % / hu < 1 %): parliamentary 2012 45.6/45.2, 2016 46.3/41.9, 2020 38.7/34.3, 2024 61.8/49.1;
presidential 2009 46.7/58.6 … 2025 43.1/49.2; local 2012 63.2/69.1, 2016 52.9/64.0, 2020 52.6/61.5,
2024 57.6/62.1. Local turnout matched −4.7 (2012), −8.8, −7.6, −7.8 pp (2024; 82 % below); fe −0.23, w 32/41.
Tested explanation: emigration is *lower* there (emigrants/1000 2025 matched −0.31, 65 % below), so register
inflation does not explain low local turnout. Note: rank FE understates this (fe 0.02 for the gap) because the share
is 0 in most UATs — see §4.

**F7. The 2018 "family" referendum stopped at the Hungarian language border.** (spice 2, high)
Referendum 2018 turnout vs Hungarian share: n 3,181, r −0.31, ρ −0.36, prho −0.35, fe −0.21, w 38/41; medians
11.5 % (hu ≥ 50 %) vs 25.0 % (hu < 1 %); matched −10.9 pp, 90 % below. Within mixed counties ρ: Arad −0.71,
Bihor −0.67, Brașov −0.64, Covasna −0.59, Satu Mare −0.51. The 2019 referendum is the opposite (47.2 vs 37.9 %).
Orthodox share vs 2018: fe 0.10, w 36/41; neo-protestant ≥ 10 % matched +5.5 pp (74 % above) but continuous
Pentecostal fe 0.10, w 24/41 (modest).

**F8. Saligny money per inhabitant is lower in Hungarian-majority places, and the mayor's party doesn't explain it.**
(spice 3, medium) `saligny_allocated_per_inhabitant` 2022-11, n 3,091: ρ −0.13, prho −0.12, fe −0.12, w 32/41;
paid (2026) fe −0.12, w 36/41; PNDL2 (2018-10) fe −0.09, w 33/41; PNDL1 fe −0.07. Matched hu ≥ 50 %: −709 lei
(66 % below). Adding "PSD mayor in 2020" (from `ro-mayor-party` 2020) as a control: fe −0.121 (unchanged); PSD mayor
itself fe 0.02. Medians: hu ≥ 50 % with UDMR mayor 4,042 lei, without 4,743; hu < 1 % with PSD mayor 4,202, other
4,108. Need is not lower (water network km/1,000 matched −2.5, 74 % below). Roma share vs Saligny: fe −0.10,
w 29/41, also not changed by the PSD control.

**F9. Pentecostal places have more births — and it is not just the Roma overlap.** (spice 2, high)
Pentecostal share vs live births/1,000 2025: r 0.42, ρ 0.29, prho 0.29, fe 0.23, w 38/41; vs share 0–14:
fe 0.30, w 40/41. Roma and Pentecostal overlap (ρ 0.37, fe 0.32), so tested: + Roma control fe 0.17 (births),
0.23 (children); UATs with < 5 % Roma only (n 2,502): fe 0.13 / 0.19, w 30/41 / 35/41. Baptist (fe 0.00) and
Adventist (−0.02) show nothing — it is Pentecostal-specific. Top: Iaslovăț and Volovăț (Suceava, ~0 % Roma) at
54 % / 48 % neo-protestant. Orthodox share: ageing index fe 0.21, births −0.09.

**F10. "Orthodox places keep their people" is an artefact of the unknown in the denominator.** (spice 1, high —
mechanism) Orthodox share (of all residents) vs absent share: ρ −0.24, fe −0.26, w 36/41. As a share of those who
declared a religion: ρ −0.10, fe −0.04, w 29/41. Every declared-group share falls mechanically where the unknown
(F1) is high, so any X that tracks the unknown (absent share, register inflation, urban) correlates with "less
Orthodox", "less Romanian", etc.

**F11. Roma by ethnicity ≠ Romani speakers.** (spice 1, high) In the 413 UATs with ≥ 10 % Roma the median ratio
Romani-mother-tongue / Roma-ethnicity is 0.08; county medians range from 0.88 (Caraș-Severin), 0.73 (Ialomița),
0.65 (Cluj), 0.55 (Bihor) to ≤ 0.03 in 17 counties (Argeș, Brașov, Buzău, Călărași, Giurgiu, Sibiu, Satu Mare …).
Augustin (Brașov) 66.9 % Roma, 0.0 % Romani; Bărbulești 82.5 / 79.1. Hungarian mother tongue exceeds Hungarian
ethnicity by 20–45 pp in Satu Mare/Bihor villages (Petrești +44.7, Cămin +39.7, Acâș +39.3 with 40.7 % Roma).

**F12. Crowding and work: within-county, not national (Simpson).** (spice 2, high)
Living floor area per inhabitant 2025: matched −6.1 m² (88 % below), fe −0.19, w 40/41. Employed share (census):
national ρ 0.03 (r −0.25) but fe −0.18 and **39 of 41 counties negative**; matched −8.1 pp (88 % below). Roma shares
are highest in central/Transylvanian counties with higher employment, which hides the within-county relation.
"Supported by other persons" +4.0 pp (96 % above). (Listed for the mechanism; see §3 for why not to promote.)

**F13. County level: Hungarian share ⇒ smaller classes, more sewers — a Transylvania effect.** (spice 1, medium)
nuts3 n 42: pupils per teacher 2025 ρ −0.56, prho −0.66 (without Harghita/Covasna ρ −0.49); sewer km per 1,000
2025 ρ 0.78, prho 0.71 (dropping the 3 most influential ρ 0.87). The Hungarian share is ~0 in ~25 counties, so this
mostly separates Transylvania from the rest; parallel-language sections are a plausible reason for classes.

**F14. County level: Roma share and mother's age at birth.** nuts3 n 42, mean age at childbirth 2024 r −0.69,
ρ −0.76, prho −0.72; dropping Constanța, Olt, Bucharest ρ −0.80. Strong and stable but see §3.

**F15. Things that are NOT there (useful negatives).** Roma share vs: transfers/inh (F4), SEAP money/inh (matched
0.00), Saligny paid share of allocation (fe −0.02), cadastre coverage (fe 0.08), emigrants (fe 0.09), absent share
(fe 0.05), pupils per school-age child (fe 0.11). Hungarian share vs absent share fe 0.10, ageing index fe −0.04.
Unknown share vs Roma share fe 0.16 (weak). County VMG beneficiaries per 1,000 vs Roma share ρ 0.39, prho 0.31 —
moderate, and not to be shown (§3).

## 3. Proposed site examples

**Prerequisite (blocking):** identity examples need a derived dataset of shares. Proposed id
`ro-census-2021-identity-shares` (period `2021`, lau + nuts3), each = column ÷ the same table's total × 100
(census residents, never domicile), suppressed cells left missing and counted in the build report:
`roma_share`, `hungarian_share`, `ethnicity_not_available_share`, `romani_mother_tongue_share`,
`hungarian_mother_tongue_share`, `pentecostal_share`, `orthodox_share`, all `sensitivity: identity`.
Published-cell n at lau: Roma 2,855, Hungarian 2,707, ethnicity unknown 2,493, Pentecostal 2,845, Romani 2,315
(nuts3: 42 for all). Every Y below was checked at the stated period: n ≥ 2,440 UATs (exam 2,444; Saligny 3,091)
or 42 counties.

```json
[
  {"id":"hard-roma-share-money-per-child-3d","theme":"hard-questions",
   "title":{"en":"Does the state's money per inhabitant count the children?","ro":"Banii statului pe locuitor țin seama de copii?"},
   "question":{"en":"Do municipalities where a larger share of residents declared Roma ethnicity in 2021 receive more or less from the state per inhabitant in 2025, and how many of their residents are children?","ro":"Localitățile în care o parte mai mare a locuitorilor și-a declarat etnia romă în 2021 primesc în 2025 mai mulți sau mai puțini bani de la stat pe locuitor și câți dintre locuitorii lor sunt copii?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"roma_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-local-budget-transfers-per-capita","indicatorId":"transfers_per_capita"},"period":"2025"},
   "z":{"ref":{"datasetId":"ro-population-age-structure","indicatorId":"share_0_14"},"period":"2026"},
   "level":"lau",
   "lookFor":{"en":"Whether the dots climb or stay flat along the Roma share, then turn the chart so the share of children faces you: a place with many children and an average amount per inhabitant has less per child. Compare r with the partial r given Z.","ro":"Dacă punctele urcă sau rămân la același nivel de-a lungul ponderii romilor, apoi rotiți graficul spre ponderea copiilor: o localitate cu mulți copii și o sumă medie pe locuitor are mai puțin pe copil. Comparați r cu r parțial dat Z."},
   "caveats":[{"en":"Places, not people: a municipality's share says nothing about any one resident or family.","ro":"Locuri, nu persoane: ponderea unei localități nu spune nimic despre vreun locuitor sau vreo familie anume."},
              {"en":"The share counts those who declared Roma ethnicity at the 2021 census; small values are hidden by INS in some places, and many people did not answer.","ro":"Ponderea îi numără pe cei care și-au declarat etnia romă la recensământul din 2021; INS ascunde valorile mici în unele locuri, iar mulți oameni nu au răspuns."},
              {"en":"Transfers are divided by the population by domicile, which includes people who live elsewhere.","ro":"Transferurile sunt împărțite la populația după domiciliu, care îi include pe cei care locuiesc în altă parte."}]},
  {"id":"health-roma-share-family-doctor-practices","theme":"health",
   "title":{"en":"Are there as many family doctors' practices where more Roma live?","ro":"Sunt la fel de multe cabinete de medicină de familie acolo unde locuiesc mai mulți romi?"},
   "question":{"en":"Do municipalities with a larger share of residents who declared Roma ethnicity in 2021 have fewer family doctors' practices per 10,000 inhabitants in 2025?","ro":"Localitățile cu o pondere mai mare a locuitorilor care și-au declarat etnia romă în 2021 au mai puține cabinete de medicină de familie la 10.000 de locuitori în 2025?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"roma_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-health-units-per-capita","indicatorId":"family_doctor_practices_per_10000"},"period":"2025"},
   "level":"lau",
   "lookFor":{"en":"Most places sit near zero on the Roma axis; look at the places far to the right and whether they sit low or high against places of the same county. Check the chip for how many counties show the same sign.","ro":"Cele mai multe localități stau aproape de zero pe axa romilor; uitați-vă la cele din dreapta și dacă stau jos sau sus față de localitățile din același județ. Verificați câte județe arată același semn."},
   "caveats":[{"en":"Places, not people.","ro":"Locuri, nu persoane."},{"en":"A practice counted in a municipality may serve patients from the villages around it.","ro":"Un cabinet numărat într-o localitate poate avea pacienți din satele din jur."}]},
  {"id":"education-roma-share-money-per-pupil-and-results-3d","theme":"education",
   "title":{"en":"Does the money per pupil keep up where more Roma live?","ro":"Țin pasul banii pe elev acolo unde locuiesc mai mulți romi?"},
   "question":{"en":"Do municipalities with a larger share of residents who declared Roma ethnicity spend less from the local budget per pupil, and how do the national evaluation results of their schools compare?","ro":"Localitățile cu o pondere mai mare a locuitorilor care și-au declarat etnia romă cheltuiesc mai puțin din bugetul local pe elev și cum se compară rezultatele școlilor lor la evaluarea națională?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"roma_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-local-budget-education-per-pupil","indicatorId":"education_spend_per_pupil"},"period":"2025"},
   "z":{"ref":{"datasetId":"ro-national-evaluation","indicatorId":"en_share_average_5"},"period":"2026"},
   "level":"lau",
   "lookFor":{"en":"Whether spending per pupil falls along the Roma share, then whether the results do; then set the exam year to 2015 and see whether the picture was the same ten years earlier.","ro":"Dacă cheltuiala pe elev scade de-a lungul ponderii romilor, apoi dacă scad rezultatele; apoi alegeți anul 2015 la examen și vedeți dacă imaginea era aceeași cu zece ani în urmă."},
   "caveats":[{"en":"Places, not people: results belong to the schools in the municipality, whose pupils may come from elsewhere; nothing here is about any pupil's ethnicity.","ro":"Locuri, nu persoane: rezultatele sunt ale școlilor din localitate, ai căror elevi pot veni din altă parte; nimic de aici nu privește etnia vreunui elev."},
              {"en":"Places with fewer than 10 candidates have no result.","ro":"Localitățile cu mai puțin de 10 candidați nu au rezultat."}]},
  {"id":"housing-roma-share-living-space","theme":"housing-environment",
   "title":{"en":"Less room per person where more Roma live?","ro":"Mai puțin spațiu pe persoană acolo unde locuiesc mai mulți romi?"},
   "question":{"en":"Do municipalities with a larger share of residents who declared Roma ethnicity in 2021 have less living floor area per inhabitant in 2025?","ro":"Localitățile cu o pondere mai mare a locuitorilor care și-au declarat etnia romă în 2021 au mai puțină suprafață locuibilă pe locuitor în 2025?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"roma_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-housing-space-ratios","indicatorId":"living_floor_area_m2_per_inhabitant"},"period":"2025"},
   "level":"lau",
   "lookFor":{"en":"The direction inside each county (the paradox chip) as well as across the country.","ro":"Direcția în interiorul fiecărui județ (indicatorul de paradox), nu doar la nivelul țării."},
   "caveats":[{"en":"Places, not people.","ro":"Locuri, nu persoane."},{"en":"Floor area counts registered dwellings; homes without papers are missing from it.","ro":"Suprafața numără locuințele înregistrate; locuințele fără acte lipsesc."}]},
  {"id":"civic-hungarian-share-parliament-vs-president-3d","theme":"civic",
   "title":{"en":"Who votes for Parliament but not for President?","ro":"Cine votează la parlamentare, dar nu și la prezidențiale?"},
   "question":{"en":"In municipalities with a larger share of residents who declared Hungarian ethnicity, how does turnout at the 2024 parliamentary election compare with the first round of the 2025 presidential election?","ro":"În localitățile cu o pondere mai mare a locuitorilor care și-au declarat etnia maghiară, cum se compară prezența la alegerile parlamentare din 2024 cu primul tur al alegerilor prezidențiale din 2025?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"hungarian_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-turnout-parliamentary","indicatorId":"turnout"},"period":"2024"},
   "z":{"ref":{"datasetId":"ro-turnout-presidential","indicatorId":"r1_turnout"},"period":"2025"},
   "level":"lau",
   "lookFor":{"en":"Turn the chart so both turnouts face you and see where the places with a Hungarian majority sit; then try earlier years of each election.","ro":"Rotiți graficul astfel încât ambele prezențe să fie în față și vedeți unde stau localitățile cu majoritate maghiară; apoi încercați anii anteriori ai fiecărui scrutin."},
   "caveats":[{"en":"Places, not people: a municipality's turnout says nothing about how any resident voted.","ro":"Locuri, nu persoane: prezența dintr-o localitate nu spune nimic despre cum a votat vreun locuitor."},{"en":"Turnout is counted against the electoral lists by domicile.","ro":"Prezența este calculată față de listele electorale după domiciliu."}]},
  {"id":"civic-hungarian-share-local-turnout","theme":"civic",
   "title":{"en":"Do Hungarian-majority places sit out their own local election?","ro":"Ocolesc localitățile cu majoritate maghiară propriile alegeri locale?"},
   "question":{"en":"Is turnout at the 2024 local elections lower in municipalities with a larger share of residents who declared Hungarian ethnicity, compared with places of the same county?","ro":"Este prezența la alegerile locale din 2024 mai mică în localitățile cu o pondere mai mare a locuitorilor care și-au declarat etnia maghiară, comparativ cu localitățile din același județ?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"hungarian_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-turnout-local","indicatorId":"turnout"},"period":"2024"},
   "level":"lau",
   "lookFor":{"en":"The paradox chip and the counties with both kinds of places (Bihor, Satu Mare, Mureș, Cluj, Sălaj); then switch to 2016 and 2020.","ro":"Indicatorul de paradox și județele cu ambele tipuri de localități (Bihor, Satu Mare, Mureș, Cluj, Sălaj); apoi treceți la 2016 și 2020."},
   "caveats":[{"en":"Places, not people.","ro":"Locuri, nu persoane."},{"en":"A local race with one strong candidate draws fewer voters anywhere.","ro":"O cursă locală cu un singur candidat puternic atrage mai puțini alegători oriunde."}]},
  {"id":"civic-hungarian-share-2018-referendum","theme":"civic",
   "title":{"en":"Where did the 2018 family referendum stop?","ro":"Unde s-a oprit referendumul pentru familie din 2018?"},
   "question":{"en":"Was turnout at the October 2018 referendum on the definition of the family different in municipalities with a larger share of residents who declared Hungarian ethnicity?","ro":"A fost prezența la referendumul din octombrie 2018 privind definiția familiei diferită în localitățile cu o pondere mai mare a locuitorilor care și-au declarat etnia maghiară?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"hungarian_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-turnout-referendum","indicatorId":"turnout"},"period":"2018"},
   "level":"lau",
   "lookFor":{"en":"Whether the dots fall along the Hungarian share inside the mixed counties, then switch Y to the 2019 referendum.","ro":"Dacă punctele coboară de-a lungul ponderii maghiarilor în județele mixte, apoi treceți Y la referendumul din 2019."},
   "caveats":[{"en":"Places, not people: nothing here says how any resident voted or what they believe.","ro":"Locuri, nu persoane: nimic de aici nu spune cum a votat vreun locuitor sau ce crede."}]},
  {"id":"civic-pentecostal-share-2018-referendum","theme":"civic",
   "title":{"en":"Did the churches bring out the 2018 vote?","ro":"Au adus bisericile oamenii la vot în 2018?"},
   "question":{"en":"Was turnout at the 2018 family referendum higher in municipalities with a larger share of residents who declared themselves Pentecostal?","ro":"A fost prezența la referendumul pentru familie din 2018 mai mare în localitățile cu o pondere mai mare a locuitorilor care s-au declarat penticostali?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"pentecostal_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-turnout-referendum","indicatorId":"turnout"},"period":"2018"},
   "level":"lau",
   "lookFor":{"en":"Pearson r against Spearman's ρ (a few places with very high shares), and the count of counties with the same sign; then put the Orthodox share on X.","ro":"r Pearson față de ρ Spearman (câteva localități cu ponderi foarte mari) și numărul de județe cu același semn; apoi puneți ponderea ortodocșilor pe X."},
   "caveats":[{"en":"Places, not people.","ro":"Locuri, nu persoane."},{"en":"Religion is the one declared at the 2021 census, three years after the vote.","ro":"Religia este cea declarată la recensământul din 2021, la trei ani după vot."}]},
  {"id":"public-money-hungarian-share-saligny","theme":"public-money",
   "title":{"en":"Did the Saligny money reach the Hungarian-majority places?","ro":"Au ajuns banii Saligny în localitățile cu majoritate maghiară?"},
   "question":{"en":"Did municipalities with a larger share of residents who declared Hungarian ethnicity receive less from the Anghel Saligny programme per inhabitant in the November 2022 allocation?","ro":"Au primit localitățile cu o pondere mai mare a locuitorilor care și-au declarat etnia maghiară mai puțini bani pe locuitor din programul Anghel Saligny la alocarea din noiembrie 2022?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"hungarian_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-public-money-per-inhabitant","indicatorId":"saligny_allocated_per_inhabitant"},"period":"2022-11"},
   "level":"lau",
   "lookFor":{"en":"Compare places of the same county (paradox chip), then put the mayor's party on the Groups tab to see whether the party, not the place, is the difference.","ro":"Comparați localitățile din același județ (indicatorul de paradox), apoi folosiți partidul primarului în fila Grupuri pentru a vedea dacă diferența ține de partid, nu de loc."},
   "caveats":[{"en":"Places, not people.","ro":"Locuri, nu persoane."},{"en":"An allocation follows the projects a town hall submitted; a place that asked for less gets less.","ro":"Alocarea urmează proiectele depuse de primărie; o localitate care a cerut mai puțin primește mai puțin."}]},
  {"id":"people-pentecostal-share-births-3d","theme":"people",
   "title":{"en":"Births, faith or something else?","ro":"Nașteri, credință sau altceva?"},
   "question":{"en":"Do municipalities with a larger share of residents who declared themselves Pentecostal in 2021 have more live births per 1,000 inhabitants in 2025, once the share who declared Roma ethnicity is in view?","ro":"Au localitățile cu o pondere mai mare a locuitorilor care s-au declarat penticostali în 2021 mai mulți născuți vii la 1.000 de locuitori în 2025, atunci când ponderea celor care și-au declarat etnia romă este luată în calcul?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"pentecostal_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-vital-rates-uat","indicatorId":"live_births_per_1000"},"period":"2025"},
   "z":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"roma_share"},"period":"2021"},
   "level":"lau",
   "lookFor":{"en":"Compare r with the partial r given Z: does the link survive when the Roma share is held fixed? Look at places with a high X and a Z near zero.","ro":"Comparați r cu r parțial dat Z: rămâne legătura când ponderea romilor e ținută fixă? Uitați-vă la localitățile cu X mare și Z aproape de zero."},
   "caveats":[{"en":"Places, not people: nothing here is about any family's faith or children.","ro":"Locuri, nu persoane: nimic de aici nu privește credința sau copiii vreunei familii."},{"en":"Births are counted by the mother's domicile.","ro":"Nașterile sunt numărate după domiciliul mamei."}]},
  {"id":"two-sources-roma-ethnicity-romani-language","theme":"two-sources",
   "title":{"en":"Roma by ethnicity, Romani by language: the same places?","ro":"Romi după etnie, romani după limbă: aceleași locuri?"},
   "question":{"en":"In the 2021 census, does the share of residents who declared Roma ethnicity match the share who declared Romani as their mother tongue?","ro":"La recensământul din 2021, ponderea locuitorilor care și-au declarat etnia romă se potrivește cu ponderea celor care au declarat romani ca limbă maternă?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"roma_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"romani_mother_tongue_share"},"period":"2021"},
   "level":"lau",
   "lookFor":{"en":"Places on the 45° line, places on the floor of the chart, and which counties each group belongs to.","ro":"Localitățile de pe linia de 45°, cele de pe baza graficului și județele cărora le aparține fiecare grup."},
   "caveats":[{"en":"Two answers to two census questions: ethnicity and mother tongue are declared separately.","ro":"Două răspunsuri la două întrebări ale recensământului: etnia și limba maternă sunt declarate separat."}]},
  {"id":"two-sources-no-answer-and-absent-population","theme":"two-sources",
   "title":{"en":"Is 'no answer' a sign of people who aren't there?","ro":"Este „fără răspuns” un semn al oamenilor care nu sunt acolo?"},
   "question":{"en":"Are the places where the 2021 census has no ethnicity for many residents the same places where many people with a domicile there were not found living there?","ro":"Sunt localitățile în care recensământul din 2021 nu are etnia pentru mulți locuitori aceleași cu cele în care mulți oameni cu domiciliul acolo nu au fost găsiți locuind acolo?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"ethnicity_not_available_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-absent-population-share","indicatorId":"absent_population_share"},"period":"2021"},
   "level":"lau",
   "lookFor":{"en":"The places top right (Iași and Vaslui along the Prut) and those with a high X and a negative Y (Ilfov suburbs); then check the paradox chip.","ro":"Localitățile din dreapta sus (Iași și Vaslui de-a lungul Prutului) și cele cu X mare și Y negativ (suburbiile Ilfovului); apoi verificați indicatorul de paradox."},
   "caveats":[{"en":"'Information not available' means the census has no answer for that person, often someone counted from administrative records; it is not a refusal.","ro":"„Informație nedisponibilă” înseamnă că recensământul nu are un răspuns pentru acea persoană, adesea numărată din registre administrative; nu este un refuz."}]},
  {"id":"education-hungarian-share-pupils-per-teacher","theme":"education",
   "title":{"en":"Smaller classes where two languages are taught?","ro":"Clase mai mici acolo unde se predă în două limbi?"},
   "question":{"en":"Do counties with a larger share of residents who declared Hungarian ethnicity have fewer pupils per teacher in 2025?","ro":"Au județele cu o pondere mai mare a locuitorilor care și-au declarat etnia maghiară mai puțini elevi la un profesor în 2025?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"hungarian_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-pupils-per-teacher-county","indicatorId":"pupils_per_teacher"},"period":"2025"},
   "level":"nuts3",
   "lookFor":{"en":"Most counties sit at zero on X; see whether the Transylvanian counties with small shares already differ from the rest, which would point to the region rather than the language.","ro":"Cele mai multe județe stau la zero pe X; vedeți dacă județele din Transilvania cu ponderi mici diferă deja de celelalte, ceea ce ar indica regiunea, nu limba."},
   "caveats":[{"en":"Counties are places, not people.","ro":"Județele sunt locuri, nu persoane."}]},
  {"id":"health-roma-share-infant-deaths-doctors-3d","theme":"health",
   "title":{"en":"Infant deaths, Roma residents and doctors: which goes with which?","ro":"Decese infantile, locuitori romi și medici: ce merge cu ce?"},
   "question":{"en":"Do counties with a larger share of residents who declared Roma ethnicity have more infant deaths per 1,000 live births, and fewer family doctors?","ro":"Au județele cu o pondere mai mare a locuitorilor care și-au declarat etnia romă mai multe decese infantile la 1.000 de născuți vii și mai puțini medici de familie?"},
   "x":{"ref":{"datasetId":"ro-census-2021-identity-shares","indicatorId":"roma_share"},"period":"2021"},
   "y":{"ref":{"datasetId":"ro-infant-mortality-uat","indicatorId":"infant_deaths_per_1000_live_births"},"period":"2025"},
   "z":{"ref":{"datasetId":"ro-medical-staff-per-capita","indicatorId":"family_doctors_per_1000"},"period":"2025"},
   "level":"nuts3",
   "lookFor":{"en":"Step through earlier years of Y: one year of infant deaths moves a lot. Compare r with the partial r given Z.","ro":"Treceți prin anii anteriori ai lui Y: un singur an de decese infantile variază mult. Comparați r cu r parțial dat Z."},
   "caveats":[{"en":"Counties are places, not people: nothing here is about any family.","ro":"Județele sunt locuri, nu persoane: nimic de aici nu privește vreo familie."},{"en":"Infant deaths are counted by the mother's domicile.","ro":"Decesele infantile sunt numărate după domiciliul mamei."}]}
]
```

**Pairs the site should NOT promote as examples (allowed, but harmful or misleading as a featured view):**
1. Roma share × exam results / bac on their own (F3). Reads as "Roma pupils fail"; the data is by school location and
   sorting between schools is invisible. Only inside a 3D with money per pupil (example above).
2. Roma share × social assistance (local `social_assistance` per inhabitant, matched +160 lei, 76 % above, but
   fe 0.08, w 14/41), county VMG beneficiaries (ρ 0.39), "supported by other persons", homemakers, employed share
   (F12). Welfare-dependency stereotype; the categories are self-declared and the budget lines mix heating aid and
   personal assistants for the disabled.
3. Roma share × births, child share, mean age at childbirth (F14, ρ −0.76) — demographic-threat tropes. Use the child
   share only as the need denominator (example 1).
4. Roma share × cadastre coverage / building permits — "illegal settlements" framing (and nothing is there: fe 0.08).
5. Roma share × local-vs-national turnout gap (matched +4.2 pp, 68 % above, but fe −0.03): feeds vote-buying claims
   that the data cannot test.
6. Pentecostal share × births without the Roma share in view (the two overlap, ρ 0.37) — becomes an ethnic proxy.
7. Any small-minority share (Turkish, Tatar, Lipovan, Serbian, Ukrainian, German, Muslim, Old-Rite) × anything: zero
   in 85–98 % of UATs, 1–3 counties carry everything → the chart shows a region and names a group.
8. "Information not available" × civic or money as if it were a group of people (it is a records artefact, F1).
9. Romani mother tongue as a stand-in for the Roma population (F11): it is a language count; ratio 0.00–0.88 by county.

## 4. What a general "what does the data show" mechanism needs (from cases here)

1. **A "share of total" transform for count indicators** that have a total column in the same dataset (identity,
   census activity, birthplace, religion…): count ÷ own total, period-matched. Without it identity cannot enter the
   correlation tab or the link finder at all (today: 0 examples, 0 links). The denominator must be the table's own
   total — dividing by domicile population understates the share by > 10 % in 1,063 UATs (case: Vaslui 0.47).
2. **"Share of those who answered"** as a second option, and a warning when an X correlates with the
   "not available" column: Orthodox share × absent population fe −0.26 → −0.04 when unknowns are removed (F10).
3. **Suppression awareness**: missing ≠ 0. Compute gap = total − Σ published columns; show "n places with hidden
   cells" and run the reading twice (missing as 0, missing as the whole gap). For Roma the reading did not move; for
   `ethnicity_unknown` a raw map is wrong in 688 UATs (up to 31.5 % of residents missing).
4. **Matched comparison as a reading**: "places with X ≥ T vs places with little X in the same county, same size fifth,
   same urban/rural: median difference, share above/below". It recovered effects the rank statistics hid: Hungarian
   parliament–president gap fe 0.02 vs matched +12 pp (94 % above) and within-county ρ 0.47–0.86 in every mixed
   county. Cause: zero-inflated X (Hungarian = 0 in 2,132 UATs) makes ranks mostly ties and counties without the
   group add pure noise to FE.
5. **Concentration warning on X**: share of zeros and share of the national total held by the top 3 parents. Above
   ~80 % zeros or ~70 % in ≤ 3 counties, say "this compares regions" (Hungarian × sewers at county: Transylvania;
   Turkish/Tatar = Dobrogea).
6. **Alternative denominators from the concept registry**: per inhabitant, per child 0–14, per pupil, per km², per
   census resident. The same data told opposite stories: transfers per inhabitant neutral (+108 lei, 52 % above) vs
   per child −4,836 lei (71 % below); water network per 1,000 lower (64 % below) vs per km² no gap (fe −0.04).
7. **Pool rare events over years** (Σ numerators ÷ Σ denominators): single-year infant mortality is 0 in 77 % of
   place-years; pooled 2015–2025 shows a clean 5.07 → 8.79 gradient (F2).
8. **Same pair across every period** as a small strip: exam gap widened 2015 → 2026 (−8.4 → −22.8 pp); Hungarian
   education spend per pupil only differs in 2025 (2012 +178, 2016 +131, 2025 −1,507) → unstable, not a finding;
   water-network gap appears only after 2005.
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
  RO_98916 (Iași) 1,733 of 5,505 (other + unknown hidden), Moșna RO_98202 (Iași) 763 of 2,421 (Roma + unknown),
  Voinești RO_166869 (Vaslui) 933 of 3,283, Gârbău RO_57948 (Cluj) 494 of 2,133, Zorlențu Mare RO_54699 179 of 873.
  Lau vs county totals: unknown 2,346,448 vs 2,484,926; Roma 568,318 vs 569,477. Suggest a build-report line per
  dataset ("n places with confidential cells, persons hidden") and a per-place flag.
- **Domicile-population jumps (paper population)** feeding every per-inhabitant denominator: Municipiul Vaslui
  (RO216) domicile 74,517 (2012) → 134,637 (2021) vs 63,035 census residents; Moșna RO_98202 1,825 → 6,232 vs 2,421;
  Grajduri (Iași) 2,498 → 7,562 vs 3,687; Scânteia RO_98916 4,911 → 11,283 vs 5,505; Prisăcani (Iași) 3,534 →
  6,205 (8,601 in 2026) vs 3,638. Registered voters follow (Moșna 1,475 in 2012 → 8,305 in 2016). Not an error in
  the pipeline, but a reason to flag these places' per-inhabitant values and turnouts.
- Bucharest is a single UAT (RO321) in identity tables, fine; no double counting found (Σ lau totals = 19,053,815 =
  Σ county totals).
- `ro-mayor-party/mayor_party` appears in the lau matrix as numeric codes; the extract's `categorical` flag was not set
  for it, so numeric scans pick it up (harmless here, but a link finder must not treat codes as values).

## 10-line summary

1. Identity data are counts only: the site has zero identity examples/links because no share dataset exists — a derived `…identity-shares` (÷ census total, not domicile) is the prerequisite.
2. "Undeclared ethnicity" (12–13 % nationally) is a paper-population signal: fe 0.555 with registered voters per census adult, 0.475 with absent share, 41/41 counties.
3. Prut-border places show it starkly: Vaslui municipality domicile 74.5 k → 134.6 k (2012–2021) vs 63 k census residents; Moșna (Iași) voters = 3.96 × adults.
4. Infant deaths pooled 2015–2025: 5.07 per 1,000 births (< 1 % Roma) → 8.79 (≥ 20 %); matched 67 % above, fe 0.14.
5. Exam gap in high-Roma places widened every round: −8.4 pp (2015) → −22.8 pp (2026) vs same-county neighbours, 39/41 counties.
6. State money per inhabitant is neutral for high-Roma places, but they are far younger: −4,836 lei per child (71 % below); fewer GP practices (62 % below).
7. Water-network "gap" is a denominator artefact: lower per 1,000 inhabitants, no gap per km²; sewer missing more often (37 % vs 14 %).
8. Hungarian-majority places: parliament minus president turnout +12 pp (94 %), local turnout −7.8 pp, 2018 family referendum 11.5 % vs 25 %.
9. Hungarian-majority places got less Saligny money per inhabitant (−709 lei, fe −0.12, 32/41) and a PSD-mayor control does not change it.
10. Pentecostal (not Baptist/Adventist) share tracks births even with Roma held fixed or excluded (fe 0.13–0.23); Orthodox × absent is a denominator artefact.
