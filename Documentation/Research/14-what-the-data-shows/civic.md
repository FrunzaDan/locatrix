# Civic: research report (agent `civic`, 2026-12-17)

Scripts and caches: `/private/tmp/claude-501/s/948579416433/scratchpad/research/civic/` (`load.py` → `cache.pkl`;
`lauvars.py`, `county.py` derive variables; `cst.py` adds county-fixed-effect OLS (`fe_ols`), partial Spearman,
drop-one; `l1`–`l7`, `c1`–`c2`, `ex.py` are the analyses). All numbers below were computed by these scripts on the
2026-12-17 extract. "FE" = within-county regression (county fixed effects), "t" its t-statistic; "ctrl" = log
residents, share 65+ (census 2021), log own revenue per inhabitant (mean 2022–24), absent share, town/commune flag.
Never paired with justice indicators.

## 1. Nature of the data

**What exists.** 146 civic indicators, all AEP-based, all at lau (3,181 UATs) and nuts3 (42):
- Turnout = voters / permanent-list registered, per election type and year: European 2009/14/19/24, local
  2012/16/20/24, parliamentary 2012/16/20/24, referendum 2009/12/18/19, presidential r1 2009/14/19/24/25 and r2
  2009/14/19/25 (25 election-rounds). `turnout` always equals 100·voters/registered (0 mismatches > 0.15 pp).
- Voters by 5 age bands × sex (count and share; shares sum to exactly 100; age-sex voters = turnout voters in every
  UAT): only 2019 referendum, 2024 European/local/parliamentary, 2025 presidential r1/r2 (+ the 2024 r1 / earlier
  per dataset: 1–3 periods).
- Mayor's party (2012/16/20/24, 170 party/alliance codes, categorical) and continuity (2016/20/24, 5 codes).
- MPs (`representation/RO.json`, not an indicator): deputies 2008–2024 by constituency with party at election;
  counters (speeches, bills, questions, motions) only for 2020 and 2024; senators have no party at all (137–178
  rows, `partyAtElection` empty).
- **There is no party vote share anywhere** (no AUR/SOS/POT/Georgescu/Simion share at any level). The
  "sovereigntist vote" can only be approximated by (a) the deputies' seat shares per county (4–29 seats per
  county; values come in steps of 1/4…1/29, n = 42) and (b) AUR mayors 2024 (30 UATs). This is the single biggest
  gap for the questions the owner asked; everything about "anti-system vote" below is about these coarse proxies.

**Distributions.** UAT turnout is roughly normal per election (e.g. parliamentary 2024: p10 37.8, median 49.9,
p90 65.3); national totals reproduce AEP's in-country figures (registered ≈ 18.0 M, i.e. well above the 2021 census
adults; domicile population 21.86 M vs 19.05 M census residents). Shares per voter age band: 18–34 share median
19.5 % (parl 2024), 65+ median 23.8 %, women median 49.4 %.

**Denominator problem (the central fact of this area).** Registered = adults by domicile, which includes emigrants
and, near the Prut, Moldovan citizens holding a Romanian domicile. Registered per census resident: median 86.5 %,
p95 103.6 %, 77 UATs > 110 %, 11 > 150 % (max Moșna, Iași, 250 %). So "turnout" is depressed wherever people are
away; see finding 2.

**Turnout > 100 %.** 330 rows in 138 UATs (counts per election: local 2020 44, referendum 2012 50, European 2024
30, local 2024 25, local 2016 20, pres r2 2014 18, r2 2009 17, European 2009 17, parl 2024 15…, parl 2012 0,
referendum 2018 0). They are small places (median 1,330 residents vs 2,894 for all UATs), concentrated in Olt
(26 UATs), Teleorman (21), Mehedinți (19), Hunedoara (9), Giurgiu (8). Repeat offenders: Tătulești (Olt) 15
election-rounds, Bărăști (Olt) 14, Bara (Timiș) 10, Gogoșu (Dolj) 10. Mechanism: voters on supplementary lists
(domicile elsewhere, or anywhere in the country for national ballots) over a tiny permanent list. Not resorts:
only Moneasa, Fundata, Limanu-type places appear, and rarely.

**Series breaks / artefacts.**
- European 2009 covers 3,016 UATs only.
- `mayor_continuity` 2016 is mostly a label artefact: 2,444 of 3,181 UATs read "another party", of which 849 are
  USL→PSD, 392 USL→PNL, 289 PDL→PNL (the 2014 merger). 2016 "same party" = 20.1 % vs 66.1 % (2020) and 68.6 % (2024).
- Deputies 2016: 41 members with an empty party and PSD written two ways ("PSD" 153, "Partidul Social Democrat" 21).
- `absent_population_share` runs from −61 to +61 (negative = residents exceed domicile: suburbs, university towns).
- Same-day ballots disagree on the registered count: local vs European 2024 (same day) in 1,343 UATs (Tătaru,
  Prahova: 775 vs 640); European vs referendum 2019 in 356 UATs (Malnaș, Covasna: 876 vs 646).

**Redundant pairs.** Turnout = voters/registered (never pair voters with registered as a finding: r = 0.97);
registered vs resident_population r = 0.99 (size); European 2024 vs local 2024 turnout r = 0.99 (same day);
`res_per_dom` is the mirror of `absent_population_share`.

## 2. Findings (best first)

**F1. Referendum turnout follows the mayor's party line, in both directions, for three referendums.** (spice 3,
confidence high). lau, FE + ctrl, within-county agreement = share of counties where that party's UATs are above the
others (≥ 5 UATs per group):
- 2012 impeachment referendum (PDL called a boycott): `ro-turnout-referendum/turnout@2012` by `mayor_party@2012`:
  USL mayor +8.9 pp (t 19.1; 97 % of 38 counties), PDL mayor −13.5 pp (t −20.9; 0 % of 24 counties). Medians 58.0 %
  (USL, n 1,317) vs 38.6 % (PDL, n 498); the gap holds in every size fifth (65.7/42.2 … 49.0/36.4). Of the 50 UAT
  rows above 100 % that day, 49 had a USL-family mayor and none a PDL mayor (PDL held 16 % of UATs).
- 2018 "family" referendum (government-backed): PSD mayor (2016) +4.3 pp (t 12.3; 95 % of 40 counties), PNL −3.1
  (t −8.6). Medians 26.4 vs 21.2.
- 2019 justice referendum (president-initiated): PSD mayor −4.0 pp (t −13.6; 8 % of counties positive), PNL +3.7.
- Same day, same voters: "referendum refusal" = European 2019 turnout − referendum 2019 turnout (median 7.0 pp, p95
  31.3, max 78.9 at Bâcleș, Mehedinți: 97.9 % voted European, 19.0 % took the referendum ballot). PSD mayor
  +5.6 pp (t 21.3), **100 % of 40 counties**; with 9 controls (adds Orthodox, Hungarian, transfers, employed share)
  +5.5 (t 21.0). Refusal also rises with share 65+ (ρ +0.38) and Orthodox share (partial +0.30), falls with
  Hungarian (−0.35).
- Placebo check: on ordinary ballots the party effect is small (parl 2024 PSD −0.1, t −0.3; local 2024 −0.6).
  Stable: refe 2012 vs 2018 turnout ρ +0.46; refe 2018 vs 2019 ρ −0.05; 2012 vs 2019 −0.09.
- Alternative explanations tested: size, age, wealth, absence, town flag, county, religion, transfers — none moves
  the coefficient by more than 15 %. Ecological: it says places, not voters, and the mayor's party may proxy the
  local party organisation rather than the mayor.

**F2. "Where many are away, turnout is low" is a denominator artefact; age is the real participation gradient.**
(spice 2, confidence high). lau, n ≈ 3,177. Turnout vs absent share is ρ −0.17…−0.46 in all 10 elections tested;
voters per **resident** adult (voters / census residents 15+) vs absent share is ρ −0.08…+0.11, partial (size,
wealth, age) −0.07…+0.15. Share 65+ keeps a positive partial (size, wealth, absent) of +0.20…+0.47 on the per-resident
measure. Table (ρ turnout~absent | ρ per-resident~absent | partial per-resident~age65): parl 2016 −0.26 | +0.11 |
+0.45; parl 2020 −0.34 | −0.01 | +0.33; parl 2024 −0.41 | −0.03 | +0.20; pres r1 2019 −0.36 | +0.10 | +0.47;
pres r1 2025 −0.43 | −0.08 | +0.37; pres r2 2025 −0.46 | −0.05 | +0.28; local 2020 −0.36 | +0.01 | +0.32; local
2024 −0.37 | +0.02 | +0.23; European 2019 −0.39 | +0.03 | +0.43; referendum 2018 −0.17 | +0.03 | +0.26.
Within county, turnout~absent is negative in 40 of 41 counties — consistent, and consistently mechanical. Three of
the site's examples (`turnout-where-many-are-away`, `turnout-away-or-age-3d`, `civic-two-rounds-and-the-diaspora`)
read as if absence lowers participation; their caveats should say the lists include the people away.

**F3. Who surged into the 2025 second round: working, Hungarian, Catholic places; not transfer-dependent or
PSD-mayor ones.** (spice 3, confidence high). lau, `r2_turnout@2025 − r1_turnout@2025` (median +5.7 pp, p5 −4.2,
p95 +14.5). ρ with employed share +0.47 (partial size/wealth +0.38, +age +0.37; positive in **41/41** counties),
Hungarian share +0.46 (partial +0.42), Roman Catholic +0.40, Orthodox −0.35, transfers per inhabitant −0.36
(partial −0.25; **0 of 41** counties positive), national-evaluation mean +0.21 (41/41 positive), unemployment
−0.28. FE multi-model (n 2,872): employed t +11.1, Hungarian +9.2, transfers −7.0, PSD mayor 2024 −6.1, absent
−4.8. UDMR-mayor UATs +4.8 pp (t 11.0, 8/8 counties); PSD-mayor −1.5 (t −8.3). In 2019 (PSD candidate in r2) the
sign was the other way: PSD mayor 2016 +1.35 (t 7.7). Biggest surges: Covasna/Harghita communes (+26…+28),
Suhaia (Teleorman) +42.5. What it can't say: who voted for whom (no vote shares).

**F4. Mehedinți (and the Olt–Dolj–Teleorman belt) has turnout no demography explains.** (spice 3, confidence
medium-high). County mean of lau residuals after age, absence, size, wealth, Hungarian share, town flag: parl 2024
Mehedinți +14.3 pp (next: Hunedoara +8.2, Bihor +8.1), pres r1 2025 +10.7 (Giurgiu +10.0), referendum refusal
2019 +14.0 (Dolj +12.8). County effects carry 19 % (national ballots) to 29 % (referendums) of the residual
variance. The same belt holds most turnout > 100 % rows and the biggest unexplained swings (parl 2020→2024: all six
largest falls are Mehedinți communes, Livezile −51.3 pp after 132 % in 2020).

**F5. Turnout > 100 % goes with contested mayoral races.** (spice 3, confidence medium). Of the 25 UATs above 100 %
at the 2024 locals, 16 changed the mayor's party (base rate 28.4 % → 7 expected; z ≈ 3.9); 19 elected a PSD mayor
(base 52.7 %). 2020: 18 of 44 changed (base 30.7 %, weaker). Singular cases: Bara (Timiș) local 2020 517 voters for
252 registered and 299 residents (205 %); Poroina Mare (Mehedinți) parl 2024 1,211 voters / 743 registered / 866
residents; Nicolae Titulescu (Olt) parl 2024 1,258 voters / 914 registered while the same year's European and local
ballots had 683 and 670.

**F6. "Paper voters" on the Prut.** (spice 2, confidence high on the data, medium on the cause). Registered voters
per census resident: Moșna (Iași) 250 %, Oancea (Galați) 215, Scânteia (Iași) 211, Municipiul Vaslui 207,
Grajduri (Iași) 200, Ferești (Vaslui) 186, Cozmești 181, Prisăcani 179, Costuleni 166; 16 of the top 60 UATs are in
Iași, 9 in Botoșani. Moșna's domicile population jumped 1,825 (2012) → 6,905 (2016) with 2,421 residents in 2021;
Grajduri 2,498 → 8,423. Turnout there is tiny (Moșna pr r1 2025 10.2 %). reg/resident vs absent share ρ +0.82
(partial size/wealth +0.83). Ask-and-point: domicile registrations of people living across the border would
produce this; the data can't name the cause.

**F7. County sovereigntist seats (AUR+SOS+POT deputies 2024): neither age nor education, but the migration region
— and the signal is weak once the Hungarian counties go.** (spice 3, confidence low-medium; coarse outcome). n 42:
born-abroad share ρ +0.48 (partial size/wealth +0.46; partial Hungarian +0.50; without the 7 counties > 10 %
Hungarian and Bucharest, n 34: +0.50; partial median age +0.42, education +0.50, age+education+GDP +0.40; drop-one
+0.54). Emigrants per 1,000 (2015–24 mean) ρ +0.41 → +0.31 (n 34) and −0.07 once born-abroad is held: the two
carry the same signal. Parliamentary turnout 2024 ρ −0.52 (−0.45 n 34). Age: share 65+ ρ 0.00 (−0.22 n 34), median
age −0.05; national-evaluation mean +0.04 (−0.10); GDP −0.16; Orthodox +0.26 but −0.19 n 34 (Hungarian proxy).
Hungarian share −0.44. OLS without Hungarian counties: R² 0.16. Top: Ialomița, Tulcea 75 % (4 seats each), Suceava,
Teleorman 60 %; born-abroad top: Botoșani 4.5 %, Iași 3.8, Vaslui 3.4, Suceava 3.3. AUR 2020 alone looked
different: urbanisation (cells ≥ 1,500/km²) ρ +0.48 (partial size/wealth +0.61), education +0.27. Answer to the
owner's question, honestly: on these data, "emigration vs age vs education" is not decidable at county level beyond
"the Moldova/emigration region votes more for these parties, older or less-educated counties do not, per se"; UAT
vote shares are needed.

**F8. The annulled 2024 round and its 2025 rerun: an ecological trap.** (spice 2, confidence medium). County: change
in r1 turnout 2024→2025 vs AUR seat share ρ +0.53 (partial Hungarian +0.46; n 34 +0.39). lau: the same change
correlates with nothing above |0.2| (age +0.12, size +0.02, absent −0.07; within county ≤ 73 % sign agreement) but
with PSD mayor +1.2 pp (t 5.9). A county-level pattern that does not exist inside counties: keep it as a warning
example, not a finding.

**F9. The 2018 "family" referendum and neo-protestant places: invisible raw, clear after age.** (spice 2,
confidence medium-high). lau: ρ neo-protestant share (Pentecostal+Baptist+Adventist+Gospel+Evangelical, of census
religion total) vs refe 2018 turnout +0.05; partial (age) +0.14; partial (age, size, wealth, absent) +0.18; FE
with 10 controls t +11.4, b = 0.37 pp per pp. Suppression: neo-protestant places are younger and younger places
vote less. Not present for 2012 (partial −0.16) or ordinary ballots (|partial| < 0.08). Also refe 2018 turnout
rises with transfers per inhabitant (ρ +0.33, 41/41 counties positive, partial +0.17 after age and absent).

**F10. The local-over-national turnout gap is small-place, Orthodox, Romanian; and where the mayor's party changes.**
(spice 2, confidence high). lau, local 2024 − parliamentary 2024 (median +11.3 pp): size ρ −0.35 (37 of 41 counties
negative), Hungarian −0.33 (within 5 % positive), Roman Catholic −0.35, Orthodox +0.30, employees per 1,000 −0.30,
hospital distance +0.28. Mayor's party changed in 2024 → bigger gap (FE t −9.2 for "same party") and higher local
turnout (t −5.3). AUR-mayor UATs +6.3 pp gap (t 4.1, n 30).

**F11. Incumbency doesn't follow money or size.** (spice 2, confidence high). Same party as in 2020: 68.5, 66.9,
69.4, 67.6, 70.6 % across own-revenue fifths; 68.3–71.2 % across size fifths; FE |t| ≤ 3.5 for every money/size/age
variable; joint within-R² 0.048. PSD kept 83 % of its 2020 mayoralties (1,134/1,362), PNL 69 % (852/1,232), UDMR
91 % (182/199). 2020→2024 flips: PNL→PSD 318, PSD→PNL 186. PSD-mayor share falls from 62.5 % (poorest own-revenue
fifth) to 43.1 % (richest), but within county with size held it vanishes (t +0.1); Orthodox share remains (t +7.5):
the PSD map is regional, not a money gradient.

**F12. The old vote where the young emigrate.** (spice 2, confidence medium-high). Over-representation of 65+ among
parl-2024 voters (65+ voter share ÷ 65+ share of resident adults; median 1.00, p5 0.80, p95 1.30) vs emigrants per
1,000: ρ +0.26, partial (size, wealth) +0.23, + old-share +0.21, FE t +10.6; same for local 2024 (t +11.5). Women
are relatively over-represented among voters where absence/emigration is high (women's voter share ÷ women's
population share; FE t +7/+8 in all four 2024–25 ballots) and under-represented in older places (t −7…−10).

**F13. Counties of the born-abroad have the lowest national turnout.** (spice 2, confidence medium). nuts3 n 42:
born-abroad share vs parl turnout 2024 r −0.72, ρ −0.70 (2016 −0.59, 2020 −0.63, local 2024 −0.65); partial
size/wealth −0.67, median age −0.76, absent −0.53, registered/resident −0.56, emigration −0.33. Lowest: Vaslui 33.0 %
(3.4 % born abroad, 114 % registered per resident), Iași 40.7, Botoșani 40.8. lau ρ only −0.29 (within county 29 %
positive): mostly a county/region effect.

**F14. AUR's 30 mayors (2024).** (spice 1, confidence low: n 30). 29 newly won (14 from PSD, 12 from PNL), 3 towns;
median residents 2,748 (all 2,894), own revenue 973 vs 1,180 lei/inh, emigrants 0.88 vs 0.62 per 1,000;
parliamentary turnout 2024 41.9 vs 49.9 % (FE −6.3 pp, t −4.2) while local turnout is average.

**F15. MPs' counters** are per person and coarse (2020/2024 only). Over 36 county pairs tested (3 counters × 12 place
indicators, n 42) the largest is speeches per deputy vs born-abroad share ρ +0.44 and vs median age −0.43: at this
many tests that is near chance, and the counters mostly reflect which parties' MPs a county elected. Not a finding.

## 3. Proposed site examples

Correlation examples (format of `correlations.json`; all n verified: lau n = 3,178–3,181, nuts3 n = 42).

```json
[
 {"id": "hard-more-voters-on-the-list-than-residents", "theme": "hard-questions",
  "title": {"en": "More names on the list than people living there?", "ro": "Mai mulți alegători pe listă decât locuitori?"},
  "question": {"en": "How does the number of voters on the permanent lists in 2024 compare with the residents counted by the 2021 census, municipality by municipality?", "ro": "Cum se compară numărul alegătorilor de pe listele permanente din 2024 cu locuitorii numărați la recensământul din 2021, localitate cu localitate?"},
  "x": {"ref": {"datasetId": "ro-census-2021-uat", "indicatorId": "resident_population"}, "period": "2021"},
  "y": {"ref": {"datasetId": "ro-turnout-parliamentary", "indicatorId": "registered"}, "period": "2024"},
  "level": "lau",
  "lookFor": {"en": "Use log axes, then the residual map: which places sit far above the trend, and are they near a border?", "ro": "Folosiți axe logaritmice, apoi harta reziduurilor: ce localități stau mult deasupra tendinței și sunt ele aproape de o graniță?"},
  "caveats": [{"en": "Lists count adults by domicile, including people who live abroad; the census counts residents of all ages. Places, not people.", "ro": "Listele numără adulții după domiciliu, inclusiv pe cei care locuiesc în străinătate; recensământul numără locuitorii de toate vârstele. Locuri, nu oameni."}]},
 {"id": "civic-voters-for-the-residents-3d", "theme": "civic",
  "title": {"en": "Voters against the people who actually live there", "ro": "Alegătorii raportați la cei care chiar locuiesc acolo"},
  "question": {"en": "Once voters are set against the residents rather than the lists, does the share of people away still go with fewer voters?", "ro": "Odată ce alegătorii sunt raportați la locuitori, nu la liste, mai merge ponderea celor plecați împreună cu mai puțini alegători?"},
  "x": {"ref": {"datasetId": "ro-census-2021-uat", "indicatorId": "resident_population"}, "period": "2021"},
  "y": {"ref": {"datasetId": "ro-turnout-presidential", "indicatorId": "r1_voters"}, "period": "2025"},
  "z": {"ref": {"datasetId": "ro-absent-population-share", "indicatorId": "absent_population_share"}, "period": "2021"},
  "level": "lau",
  "lookFor": {"en": "Log axes; compare the partial correlation with Z to the turnout examples that use the share of people away.", "ro": "Axe logaritmice; comparați corelația parțială cu Z cu exemplele de prezență care folosesc ponderea celor plecați."},
  "caveats": [{"en": "Turnout divides by the permanent lists, which include people abroad; this view divides by residents instead. Census 2021 against the 2025 vote.", "ro": "Prezența împarte la listele permanente, care îi cuprind și pe cei din străinătate; această vedere împarte la locuitori. Recensământul din 2021 față de votul din 2025."}]},
 {"id": "civic-second-round-and-jobs-3d", "theme": "civic",
  "title": {"en": "Who came back for the second round?", "ro": "Cine a revenit la turul al doilea?"},
  "question": {"en": "Among places with a similar first-round turnout in 2025, was second-round turnout higher where a larger share of residents had a job?", "ro": "Între localitățile cu o prezență asemănătoare în primul tur din 2025, a fost prezența în turul al doilea mai mare acolo unde o pondere mai mare a locuitorilor avea un loc de muncă?"},
  "x": {"ref": {"datasetId": "ro-census-2021-activity-rates", "indicatorId": "employed_share"}, "period": "2021"},
  "y": {"ref": {"datasetId": "ro-turnout-presidential", "indicatorId": "r2_turnout"}, "period": "2025"},
  "z": {"ref": {"datasetId": "ro-turnout-presidential", "indicatorId": "r1_turnout"}, "period": "2025"},
  "level": "lau",
  "lookFor": {"en": "The partial correlation against r, and the same-sign chip across counties.", "ro": "Corelația parțială față de r și eticheta cu același semn în județe."},
  "caveats": [{"en": "Places, not people: nothing here says who voted or for whom. Employment is from the 2021 census.", "ro": "Locuri, nu oameni: nimic de aici nu spune cine a votat sau cu cine. Ocuparea provine din recensământul din 2021."}]},
 {"id": "hard-state-money-and-the-second-round-3d", "theme": "hard-questions",
  "title": {"en": "Does state money keep people home in a second round?", "ro": "Țin banii de la stat oamenii acasă la un tur al doilea?"},
  "question": {"en": "Among places with a similar first-round turnout in 2025, how does second-round turnout move with transfers from other budgets per inhabitant?", "ro": "Între localitățile cu o prezență asemănătoare în primul tur din 2025, cum se mișcă prezența din turul al doilea cu transferurile de la alte bugete pe locuitor?"},
  "x": {"ref": {"datasetId": "ro-local-budget-transfers-per-capita", "indicatorId": "transfers_per_capita"}, "period": "2024"},
  "y": {"ref": {"datasetId": "ro-turnout-presidential", "indicatorId": "r2_turnout"}, "period": "2025"},
  "z": {"ref": {"datasetId": "ro-turnout-presidential", "indicatorId": "r1_turnout"}, "period": "2025"},
  "level": "lau",
  "lookFor": {"en": "Whether the sign of the partial correlation differs from r's; try log X.", "ro": "Dacă semnul corelației parțiale diferă de cel al lui r; încercați X logaritmic."},
  "caveats": [{"en": "Small communes receive more per inhabitant; the third axis holds the first round, not size.", "ro": "Comunele mici primesc mai mult pe locuitor; a treia axă ține constant primul tur, nu mărimea."}, {"en": "Places, not people.", "ro": "Locuri, nu oameni."}]},
 {"id": "hard-family-referendum-and-state-money-3d", "theme": "hard-questions",
  "title": {"en": "The 2018 referendum and the state's money", "ro": "Referendumul din 2018 și banii statului"},
  "question": {"en": "Was turnout at the 2018 referendum higher in places living more on transfers, among places with a similar share of residents aged 65 and over?", "ro": "A fost prezența la referendumul din 2018 mai mare în localitățile care trăiesc mai mult din transferuri, între cele cu o pondere asemănătoare a locuitorilor de 65 de ani și peste?"},
  "x": {"ref": {"datasetId": "ro-local-budget-transfers-per-capita", "indicatorId": "transfers_per_capita"}, "period": "2018"},
  "y": {"ref": {"datasetId": "ro-turnout-referendum", "indicatorId": "turnout"}, "period": "2018"},
  "z": {"ref": {"datasetId": "ro-population-age-structure", "indicatorId": "share_65_plus"}, "period": "2018"},
  "level": "lau",
  "lookFor": {"en": "The same-sign chip by county, then R² with and without Z.", "ro": "Eticheta cu același semn pe județe, apoi R² cu și fără Z."},
  "caveats": [{"en": "Places, not people. Transfers are larger per inhabitant in small communes.", "ro": "Locuri, nu oameni. Transferurile sunt mai mari pe locuitor în comunele mici."}]},
 {"id": "civic-two-referendums-a-year-apart", "theme": "civic",
  "title": {"en": "Two referendums, a year apart", "ro": "Două referendumuri, la un an distanță"},
  "question": {"en": "Did the places that turned out for the 2018 referendum also turn out for the one of 2019?", "ro": "Au venit la referendumul din 2019 aceleași localități care au venit la cel din 2018?"},
  "x": {"ref": {"datasetId": "ro-turnout-referendum", "indicatorId": "turnout"}, "period": "2018"},
  "y": {"ref": {"datasetId": "ro-turnout-referendum", "indicatorId": "turnout"}, "period": "2019"},
  "level": "lau",
  "lookFor": {"en": "Compare with how alike two ordinary elections are; then the residual map.", "ro": "Comparați cu cât de asemănătoare sunt două alegeri obișnuite; apoi harta reziduurilor."},
  "caveats": [{"en": "The two referendums were called by different sides and asked different questions.", "ro": "Cele două referendumuri au fost convocate de tabere diferite și au pus întrebări diferite."}]},
 {"id": "civic-impeachment-and-family-referendums", "theme": "civic",
  "title": {"en": "2012 and 2018: the same places at the polls?", "ro": "2012 și 2018: aceleași localități la urne?"},
  "question": {"en": "Do the places with a high turnout at the 2012 referendum also show a high turnout at the 2018 one?", "ro": "Au localitățile cu prezență mare la referendumul din 2012 și o prezență mare la cel din 2018?"},
  "x": {"ref": {"datasetId": "ro-turnout-referendum", "indicatorId": "turnout"}, "period": "2012"},
  "y": {"ref": {"datasetId": "ro-turnout-referendum", "indicatorId": "turnout"}, "period": "2018"},
  "level": "lau",
  "lookFor": {"en": "Set it beside the 2018–2019 example: which pair looks alike?", "ro": "Puneți-l lângă exemplul 2018–2019: care pereche seamănă?"},
  "caveats": [{"en": "In 2012 part of the parties called for staying home; turnout then also measures who followed that call. Places, not people.", "ro": "În 2012 o parte a partidelor a cerut să nu se meargă la vot; prezența măsoară atunci și cine a urmat acest îndemn. Locuri, nu oameni."}]},
 {"id": "civic-covid-election-and-the-next", "theme": "civic",
  "title": {"en": "The pandemic election and the next one", "ro": "Alegerile din pandemie și următoarele"},
  "question": {"en": "Which places moved against the national rise in parliamentary turnout between 2020 and 2024?", "ro": "Ce localități s-au mișcat împotriva creșterii naționale a prezenței la parlamentare între 2020 și 2024?"},
  "x": {"ref": {"datasetId": "ro-turnout-parliamentary", "indicatorId": "turnout"}, "period": "2020"},
  "y": {"ref": {"datasetId": "ro-turnout-parliamentary", "indicatorId": "turnout"}, "period": "2024"},
  "level": "lau",
  "lookFor": {"en": "The residual map: do the places far below the trend cluster in one county?", "ro": "Harta reziduurilor: se grupează localitățile mult sub tendință într-un singur județ?"},
  "caveats": [{"en": "Turnout above 100 % exists in AEP's data (voters on supplementary lists); such places sit at the edges.", "ro": "Prezența de peste 100 % există în datele AEP (alegători pe liste suplimentare); aceste localități stau la margini."}]},
 {"id": "civic-same-day-two-ballots-2024", "theme": "two-sources",
  "title": {"en": "One day, two ballots: June 2024", "ro": "O zi, două buletine: iunie 2024"},
  "question": {"en": "Local and European elections were held on the same day in 2024: does every municipality report the same turnout for both?", "ro": "Alegerile locale și europarlamentare s-au ținut în aceeași zi în 2024: raportează fiecare localitate aceeași prezență la ambele?"},
  "x": {"ref": {"datasetId": "ro-turnout-european", "indicatorId": "turnout"}, "period": "2024"},
  "y": {"ref": {"datasetId": "ro-turnout-local", "indicatorId": "turnout"}, "period": "2024"},
  "line": "identity",
  "level": "lau",
  "lookFor": {"en": "Places on the dashed line match; the few far from it are worth a look in both ballots.", "ro": "Localitățile de pe linia punctată se potrivesc; puținele departe de ea merită privite la ambele scrutine."},
  "caveats": [{"en": "The two permanent lists may differ slightly, and voters away from home could vote only in the European election.", "ro": "Cele două liste permanente pot diferi puțin, iar alegătorii aflați departe de casă puteau vota doar la europarlamentare."}]},
 {"id": "civic-born-abroad-and-turnout-3d", "theme": "civic",
  "title": {"en": "Counties of the born-abroad at the polls", "ro": "Județele celor născuți în străinătate, la urne"},
  "question": {"en": "Is parliamentary turnout lower in counties with more residents born abroad, among counties with similar emigration?", "ro": "Este prezența la parlamentare mai mică în județele cu mai mulți locuitori născuți în străinătate, între județele cu o emigrare asemănătoare?"},
  "x": {"ref": {"datasetId": "ro-census-2021-birthplace-shares", "indicatorId": "born_abroad_share"}, "period": "2021"},
  "y": {"ref": {"datasetId": "ro-turnout-parliamentary", "indicatorId": "turnout"}, "period": "2024"},
  "z": {"ref": {"datasetId": "ro-domicile-migration-rates", "indicatorId": "emigrants_per_1000"}, "period": "2024"},
  "level": "nuts3",
  "lookFor": {"en": "How much of the flat view is left when emigration is the third axis.", "ro": "Cât rămâne din vederea plată când emigrarea este a treia axă."},
  "caveats": [{"en": "Born abroad includes children born to Romanians abroad and people born in the Republic of Moldova. Lists include people living abroad.", "ro": "Născuții în străinătate includ copii ai românilor născuți peste hotare și persoane născute în Republica Moldova. Listele îi cuprind și pe cei care locuiesc în străinătate."}]},
 {"id": "civic-mayor-or-parliament-3d", "theme": "civic",
  "title": {"en": "Out for the mayor, home for Parliament?", "ro": "La vot pentru primar, acasă pentru Parlament?"},
  "question": {"en": "Where is local turnout in 2024 much higher than parliamentary turnout the same year, and does that follow size?", "ro": "Unde este prezența la locale din 2024 mult peste cea de la parlamentarele din același an și urmează asta mărimea localității?"},
  "x": {"ref": {"datasetId": "ro-turnout-parliamentary", "indicatorId": "turnout"}, "period": "2024"},
  "y": {"ref": {"datasetId": "ro-turnout-local", "indicatorId": "turnout"}, "period": "2024"},
  "z": {"ref": {"datasetId": "ro-population-uat", "indicatorId": "population_domicile"}, "period": "2024"},
  "level": "lau",
  "lookFor": {"en": "Turn the cube: do the dots far above the trend sit at the small end of the depth axis?", "ro": "Rotiți cubul: stau punctele mult deasupra tendinței la capătul mic al axei de adâncime?"},
  "caveats": [{"en": "Places, not people.", "ro": "Locuri, nu oameni."}]},
 {"id": "voters-older-where-people-emigrate-3d", "theme": "people",
  "title": {"en": "Older women at the polls where people emigrate", "ro": "Femeile vârstnice la urne acolo unde oamenii emigrează"},
  "question": {"en": "Among places with a similar share of residents aged 65 and over, are women aged 65 and over a larger share of the 2024 parliamentary voters where more people emigrate?", "ro": "Între localitățile cu o pondere asemănătoare a locuitorilor de 65 de ani și peste, sunt femeile de 65 de ani și peste o parte mai mare a alegătorilor la parlamentarele din 2024 acolo unde emigrează mai mulți?"},
  "x": {"ref": {"datasetId": "ro-domicile-migration-rates", "indicatorId": "emigrants_per_1000"}, "period": "2024"},
  "y": {"ref": {"datasetId": "ro-voters-age-sex-parliamentary", "indicatorId": "women_65_plus_share"}, "period": "2024"},
  "z": {"ref": {"datasetId": "ro-population-age-structure", "indicatorId": "share_65_plus"}, "period": "2024"},
  "level": "lau",
  "lookFor": {"en": "Compare r with the partial correlation: does the third axis change the sign?", "ro": "Comparați r cu corelația parțială: schimbă a treia axă semnul?"},
  "caveats": [{"en": "Places, not people; a single year of emigration is noisy in small communes.", "ro": "Locuri, nu oameni; un singur an de emigrare este zgomotos în comunele mici."}]}
]
```

Groups examples (format of `groups.json`, `by: indicator`, `within: true`):
- `referendum-2012-by-mayor-party`: indicator `ro-turnout-referendum/turnout@2012`, byIndicator
  `ro-mayor-party/mayor_party@2012`. Title en "Did the 2012 referendum turn out by the mayor's party?" / ro "A votat
  referendumul din 2012 după partidul primarului?". Question: how turnout compares between places whose mayor (elected
  a month earlier) stood for different parties. lookFor: overlap of boxes, and whether the gap remains in every size
  band. Caveats: part of the parties called for a boycott; the party is the mayor's, not the voters'.
- `referendum-2018-by-mayor-party`: `ro-turnout-referendum/turnout@2018` by `mayor_party@2016`.
- `referendum-2019-by-mayor-party`: `ro-turnout-referendum/turnout@2019` by `mayor_party@2016`; lookFor "set it
  beside 2018: do the same groups lead?".
- `second-round-2025-by-mayor-party`: `ro-turnout-presidential/r2_turnout@2025` by `mayor_party@2024`.
(Medians verified: 2012 USL 58.0 / PDL 38.6; 2018 PSD 26.4 / PNL 21.2; 2019 PSD 36.5 / PNL 42.6 / UDMR 46.2; r2 2025
PSD 53.1 / PNL 55.1 / UDMR 59.1; every group ≥ 195 UATs.)

## 4. What a general "what does the data show" mechanism needs (from this area)

1. **Differences between two indicators as an axis** (not % change of one): European − referendum turnout the same
   day (F1, t 21), r2 − r1 (F3), local − parliamentary (F10). The strongest signals in this area exist only as
   differences of two published indicators. Offer "X − Y in pp" and "X ÷ Y" when units match.
2. **Choosing the denominator**: voters ÷ registered vs voters ÷ resident adults flipped F2 from "absence lowers
   participation" to "absence only inflates the list". The mechanism should warn whenever a rate's denominator is
   by domicile and the other axis measures absence/emigration (shared-component artefact), and offer the
   alternative denominator.
3. **Shares from counts** for identity data (ethnicity, religion are published as counts only; counts correlate with
   size): a ratio builder (count ÷ its own total) is required to ask any identity question.
4. **Within-county fixed effects and county residuals**: F1 and F4 rest on "same county, similar place". A view that
   ranks counties by their mean residual (Mehedinți +14 pp) and reports within-county regression would surface what
   region-level patterns hide; the existing "same sign in k of m" chip is the right idea but needs ≥ 15 places per
   group to be stable at lau.
5. **Categorical × numeric with controls**: mayor's party works only in Groups, with size fifths. It needs county
   fixed effects and 2–5 numeric controls (the party effects survived 9 controls; the PSD-vs-money pattern of F11
   vanished under one).
6. **Suppression and reversal warnings**: flag when |partial| > |raw| (neo-protestants 0.05 → 0.18, F9) and when the
   partial changes sign (transfers vs r2 turnout: raw +0.10, given r1 −0.22).
7. **Ecological-level warning**: compute the same pair at the level below; F8 is strong between counties (+0.53) and
   absent inside them. Show both whenever the lower level exists.
8. **Granularity and ties**: seat shares in steps of 1/4…1/29 — report the number of distinct values and warn when
   most values tie (the 2024 sovereigntist seat share has 17 distinct values in 42 counties).
9. **Small-number noise**: absolute turnout swings shrink with size (|Δ r1 2024→25| vs log residents ρ −0.29); offer
   population weighting or a funnel view before ranking "biggest swings".
10. **Label-break detection**: a categorical "continuity" built on party names breaks on mergers/alliances (2016).
    Check transition matrices for mass label changes and warn.
11. **Stability across elections**: repeat a turnout finding across 3+ elections automatically (F2 holds in 10/10;
    F8 holds in none).
12. **Same-day consistency checks** as data-quality signals: registered counts and turnout of ballots held the same
    day should match (1,343 and 356 UATs don't; see §5).

## 5. Data problems to report

- No party vote shares at any level (blocks every anti-system/sovereigntist question at UAT; county seats are a crude
  stand-in).
- Turnout > 100 %: 330 rows / 138 UATs (repeaters Tătulești RO_129317 15×, Bărăști RO_125757 14×, Bara RO_155662
  10× incl. local 2020 205.2 %: 517 voters / 252 registered / 299 residents).
- Single-election spikes: Poroina Mare RO_113153 parl 2024 1,211 voters / 743 registered (163 %); Nicolae Titulescu
  RO_127714 parl 2024 1,258 / 914 (137.6 %) vs 683 European and 670 local the same year; Livezile RO_112600 parl
  2020 1,197 / 905 (132 %), then 80.99 % in 2024.
- Same day, different numbers: Radovan RO_73852 local 2024 835 voters vs European 616 on 1,068 registered (78.2 vs
  57.7 %); Tătaru RO_135681 registered 775 (local) vs 640 (European), European turnout 101.1 %; Malnaș RO_64504
  registered 876 (European 2019) vs 646 (referendum 2019) and the only negative "refusal" (−9.1 pp).
- Registered ≫ residents near the Prut: Moșna RO_98202 (Iași) 250 % (domicile 1,825 in 2012 → 6,905 in 2016),
  Grajduri (Iași) 200 % (2,498 → 8,423), Municipiul Vaslui 207 %, Oancea (Galați) 215 %, Scânteia (Iași) 211 %.
  Cozmești, Ferești, Oancea doubled registered voters between 2020 and 2024 (2,183 → 4,136; 1,659 → 3,479; 1,529
  → 2,544).
- `mayor_continuity` 2016 counts USL→PSD/PNL and PDL→PNL as "another party" (1,530 of 2,444); document it or
  recode alliances.
- `representation/RO.json`: senators have no party; deputies 2016 have 41 empty parties and two spellings of PSD.
- European 2009 turnout covers 3,016 of 3,181 UATs.

## Summary (10 lines)

1. No party vote shares exist in the published data; the "anti-system vote" can only be proxied by county deputies' seats (n 42) and 30 AUR mayors.
2. Referendum turnout follows the mayor's party in all three referendums: 2012 PDL-mayor UATs −13.5 pp (0 % of 24 counties positive), USL +8.9; 2018 PSD +4.3; 2019 PSD −4.0.
3. Same day in 2019, PSD-mayor places refused the referendum ballot 5.6 pp more than similar places in the same county, in 40 of 40 counties (t 21); Bâcleș 98 % European vs 19 % referendum.
4. "Low turnout where people are away" is a denominator artefact: per resident adult the absence effect is ≈ 0 in 10 of 10 elections; age remains the real gradient.
5. The 2025 second-round surge came from employed (41/41 counties), Hungarian and Catholic places, and stayed away from transfer-dependent (0/41) and PSD-mayor places.
6. Mehedinți's turnout is ~14 pp above what age, absence, size and wealth predict; the Olt–Dolj–Teleorman–Mehedinți belt holds most of the 330 turnout > 100 % rows.
7. Turnout > 100 % at the 2024 locals went with mayor turnover (16 of 25 vs 7 expected).
8. Registered voters reach 2–2.5× residents in Prut-border communes (Moșna 250 %), whose domicile population quadrupled after 2012.
9. County sovereigntist seats follow the born-abroad/emigration region (ρ +0.5 even without Hungarian counties), not age or education — but R² 0.16; UAT vote shares are needed to settle it.
10. Incumbency is flat across money and size (≈ 68 % keep the party in every fifth); PSD's lead in poor communes disappears within county once size is held.
