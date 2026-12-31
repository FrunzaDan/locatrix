# 19 — Examples for every Analytics tab (2026-12-31)

**Status: accepted by the owner on 2026-12-31, with the recommendation on all four decisions** ([ADR-0145](../ADR/0145-examples-in-every-analytics-tab.md)). The tables are the proposal as approved. Applied, Groups holds 10 examples, the county fund among them: the one on investment in communes and towns was left out,
because it counts one budget title only; with EU and PNRR projects communes and towns are nearly level in 2025 (45 and 42 %) and the order turns in 2023 (29 and 42 %). Two fact-checks (74 findings) and a Romanian edit (61 changes) followed.
The copied 2022 revenue of the communes of Dolj, found on the way, is withheld. Builds on [Research 18](18-correlation-review.md) and [ADR-0144](../ADR/0144-fewer-examples-and-links-that-say-something-new.md).

How it was done: a scan of every published rate (spread over the years, groups of municipalities, national series), 14 agents with one topic each, then sceptics who recomputed every proposal and tried to disprove it, an agent
who checked odd figures against the source files, and two who looked for what was missing (one wrote 63 visitors' questions before reading any proposal, one went through all 330 datasets). Their finds went to two more sceptics.
Tests: other years, inside counties or regions, equal size, wealth and age, shared denominators, breaks, gaps, small numbers, one place. Figures come from the published data of 2026-12-31. **No browser check was made.** ρ is the rank correlation. Places, never people; nothing here shows a cause.

## Main conclusions

1. **Two things separate counties more than anything else:** work and schooling (22 % of all differences; București, Cluj and Timiș against Vaslui, Teleorman and Botoșani) and age (12 %).
2. **Romania became richer, longer-lived and older, but most gaps between counties did not close.** Top fifth against bottom fifth: pay 1.40 times (2008) and 1.38 (2025), GDP per inhabitant 2.61 (2012) and 2.64 (2024), life expectancy 3.2 years (1990) and 3.1 (2025).
   They opened for doctors (3.5 to 4.6 times, 2015-2025) and employees (1.66 to 2.26, 1992-2024). They closed for modernised town streets and, after 65, for years left to live between regions (1.7 to 0.7).
3. **Same gap, other counties.** Ilfov went from 33rd youngest to the youngest (1992-2026), Hunedoara from 13th to 38th. Large cities are now older than the communes beside them.
4. **National averages hide regions moving in opposite directions.** Early school leaving halved in Nord-Est and Vest and stayed in Sud-Est. Women's work rose in București-Ilfov and not in Sud-Est.
5. **Being near a city brings work, not better marks:** 36 % of residents at work in commuting zones against 33 % elsewhere; exam marks 5.77 against 5.81, in cities 7.50.
6. **Small towns are the quiet losers:** at equal county and size 2.7 points older than communes, though they were younger in 1992.
7. **Several simple answers fade when more is held equal.** Distance to a hospital and family doctors lose their link with the death rate once age and schooling are equal.
8. **Party:** no money figure differs by the mayor's party in a clear and stable way, with one exception that favours no party: the county council's fund gives more to town halls led by the party that came first in the county (below).

## Coverage: 330 datasets

Used by an example today: 112 datasets, 154 of 2,941 indicators.

| Topic | Datasets | Used today | Added here | Left out, mostly because |
|---|---|---|---|---|
| demographics | 30 | 17 | births and deaths, urban areas | counts behind a rate already used; projections are a model |
| economy | 43 | 12 | - | nominal totals; firm registers have one date; county lines of firm results follow surviving firms |
| labour | 17 | 9 | women's work | regional survey figures with breaks |
| education | 24 | 9 | early leavers, mixed classes | counts; short series |
| health | 30 | 14 | - | duplicates of beds and doctors; causes of death change coding |
| public money | 27 | 10 | - | nominal totals, programme lists, one date |
| infrastructure | 16 | 2 | district heat, town streets | network lengths already told by people connected |
| housing | 15 | 6 | - | census recounts of 2011 and 2021 make half of the growth |
| environment | 18 | 3 | - | one date; rivers are alike by construction |
| climate | 8 | 0 | hot days | scenarios are models; heating need says less than hot days |
| hazards | 6 | 0 | - | one date or no change; no dataset holds flood money by place |
| land | 7 | 4 | - | land register above 100 % in 213 municipalities |
| transport | 24 | 5 | car age, motorways by region | counts; reclassified roads by county |
| tourism | 12 | 2 | - | ten places hold 45 % of nights, and it does not change |
| heritage | 10 | 0 | - | a library shown as 0 may also mean no value |
| society | 17 | 6 | pensions against pay | short or broken series |
| safety | 7 | 3 | road deaths | breaks; counties swapped in the source |
| civic | 19 | 10 | - | the rest repeats turnout |

## Over time: 12 today, 24 proposed

**Keep (5):** research, infant deaths, large emitters, air passengers, rail passengers.

**Change (6)**

| Card | Change | Why |
|---|---|---|
| productivity | Romania and the two highest and two lowest regions, others grey | EU = 100: Romania 9 → 50, București-Ilfov 22 → 96, Nord-Est 5 → 29 (2000-2024) |
| poverty-risk | the same | 24.6 → 18.4 % nationally; the order of regions hardly moved (0.95) |
| motorways | by region, `ro-public-roads-county/motorways_km` | Sud-Muntenia 318 km, Oltenia 0 in 2025; the text must say expressways are not counted. Loses 1970-1994 |
| life-expectancy | Eurostat series, or drop "pandemic" | INS shows the low in 2022, a year late |
| wastewater | text | București enters in one step in 2011, a third of the rise |
| emigrants | text | five Moldavian counties made 45 % of 2025, mostly registers with people who do not live there |

**Cut (1):** household-income. Nominal, with missing regional years; the finding (positions did not change) cannot be drawn.

**New (13)**, places by a stated rule:

| # | Question | Lines | Result |
|---|---|---|---|
| 1 | Are large cities now older than the communes next to them? | three largest cities after București, each with its most populous neighbour commune | share 65+ 1992 → 2026: Timișoara 8.4 → 22.5 %, Giroc 15.8 → 9.3 % |
| 2 | Which counties were young in 1992, and which are now? | three largest falls and rises in rank, others grey | Ilfov 33 → 1, Hunedoara 13 → 38, Tulcea 9 → 34 |
| 3 | Did the counties with large cities get their jobs back? | counties of the six largest cities after București by employees in 1991 | against 1991: Timiș 0.98, Cluj 0.92, Iași 0.79, Constanța 0.69, Brașov 0.66, Galați 0.56 |
| 4 | Do women work as often in every region? | two highest, two lowest regions, others grey | 2002 → 2025: București-Ilfov 55 → 77 %, Sud-Est 52 → 50; new definition in 2021 |
| 5 | Are pensions keeping up with pay? | Romania, two highest, two lowest counties | 45 % (2008), 54 (2011), 42 (2019), 53 (2025); the start year decides |
| 6 | Do fewer young people leave school early in every region? | two largest falls, two smallest, others grey | 2000-02 → 2023-25: Nord-Est 28 → 15 %, Vest 22 → 10, Sud-Est 24 → 25 |
| 7 | Did family doctors' practices follow people out of the city? | three city and commune pairs | per 10,000, 2005 → 2025: Florești 5.8 → 1.3, Cluj-Napoca 5.3 → 4.8; 2003 is incomplete |
| 8 | Are there counties left with more births than deaths? | three highest and lowest in 2000, others grey | 13 counties in 2000, 4 in 2019, 0 in 2024 |
| 9 | How many years are left after 65, in every region? | two lowest and two highest of 1990-92, others grey | gap 1.7 → 0.7 years; Nord-Vest 13.4 → 17.1 |
| 10 | How many hot days are there now, in the plain and in the mountains? | București, Călărași, Harghita, Suceava, Romania | 14 a year (1961-90) → 32 (2013-22), up in 42 of 42 counties; other weather files from 2023 |
| 11 | How old are the registered cars? | three highest and lowest counties, others grey | over 12 years: 47 → 76 % (2013-2023), up in 42 of 42; many are never taken off the register |
| 12 | Which large cities still have district heating? | six largest cities | heat per inhabitant 1995 → 2025: București 3.8 → 1.2, Galați 2.4 → 0.04; all heat sold, not only homes |
| 13 | Do fewer people die on the roads? | Romania | 2,800 (2007) → 1,296 (2025), down in 42 of 42 counties |

Reserve: modernised roads, deaths from accidents and violence by region, reported domestic violence, emissions by town, maize, EU money in town-hall spending, new homes, older workers.
Dropped: factory towns, research staff, own revenue share, air passengers by region, land register, counties swapping places in life expectancy (years after 65 is firmer), baccalaureate lines, libraries, the smallest counties of 1992, Vaslui.

## Groups: 38 today, 10 proposed (11 with the county fund)

**Keep (3):** own-revenue-by-county; employees-urban-rural (reworded: 163 against 74 at equal size, small town against commune); capital-spending-by-mayor-continuity (places where the party stayed had invested 21 % more in 2023, 9 % over the whole term).

**Change (2):** evaluation-score-by-size → by urban area (7.50 city, 5.77 around, 5.81 elsewhere). turnout-local-by-mayor-party → by mayor continuity ("Do more people vote where the town hall changes hands?", 63.5 against 60.2 %, clear in 2020 and 2024, weaker in 2016; almost nothing in large places).

**New (5):** all municipal.

| Question | Form | Result |
|---|---|---|
| Which places have no family doctor's practice? | `family_doctor_practices_per_10000` 2025 by size | none in 32, 14, 9, 4, 1 % of places, smallest to largest fifth; 381 places |
| Are small towns older than communes of the same size? | `share_65_plus` 2026, town or commune, by size | equal overall; +2.7 points at equal county and size, younger in 1992 |
| Do more people work where a city is near? | `employed_share` 2021 by urban area | 46.6, 36.3, 32.9 % |
| Where do several grades share a class? | `classes_grades_together_share` 2025-26 by size | 70, 13, 5, 6, 3 % |
| Do communes put more of their money into investment than towns? | `capital_expenditure_share` 2025, town or commune, by size | 32 against 14 %; -13 points at equal size, no gap in 2016 |

**For the owner: the county council's fund.** "Does it give more to town halls led by the party that came first in the county council election?" 2025: 176 against 123 lei per inhabitant, higher in 36 of 41 counties; +41 % (2023), +28 % (2024), +45 % (2025) at equal county and size.
Both ways: in PSD-led counties PSD mayors got 173 and PNL ones 117; in PNL-led counties 140 and 194. The 2023 money follows the 2020 election, the 2025 money the 2024 one. Shuffled counties never give such a gap; formula money shows none; need and size change nothing.
Weaker sides: only 10 PNL-led counties in 2025, six the expected way; first in votes is not always who leads; the fund is about 3 % of revenue; the reason is not in the data. Needs one small derived indicator and an exception to ADR-0144, point 4.

**Cut (33):** 20 by party or continuity (no gap both clear and stable, or it repeats a public boycott), 13 by size, town or county. Turnout in towns and villages goes: at truly equal size the gap is +0.5 points, not clear; the tab's largest size band runs from 5,500 people to București.

## Gaps: 21 today, 11 proposed

| # | Question | Form | Result |
|---|---|---|---|
| 1 new | Is pay in the counties getting closer? | `net_earnings`, ratio, catch-up in % | 1.40 → 1.38 (2008-2025) |
| 2 changed | Do the counties with the smallest economies catch up? | `gdp_per_inhabitant`, ratio | 2.61 → 2.64; two cards merged |
| 3 changed | Are jobs spread more evenly than in 1992? | `employees_per_1000`, ratio | 1.66 → 2.26 between counties; municipalities the other way, because towns lost jobs |
| 4 changed | Do the counties with the fewest doctors get more? | `doctors_per_1000`, ratio | 3.5 → 4.6; the large medical centres pull away; doctors in training probably counted |
| 5 new | Are the counties with the fewest people on sewers catching up? | `sewer_share`, difference | 38.9 → 47.4 points in the same 41 counties; as a ratio 2.56 → 2.44 |
| 6 changed | How far apart are town halls in money of their own? | `own_revenue_excl_income_tax_per_capita`, ratio, no catch-up | three stretches: 9.1 → 5.2 (2004-18), 4.3 → 4.8 (2019-22), 5.0 → 4.4 (2023-25) |
| 7 new | Do people live longer in every county alike? | `life_expectancy_birth`, difference | 3.2 → 2.4 (2007) → 3.1 years |
| 8 kept | Are regions closer in how many babies die? | `infant_mortality_rate`, difference | 11.4 → 4.8; as a ratio 1.8 → 2.4 |
| 9 changed | Are baccalaureate pass rates closer? | `bac_pass_rate`, difference | 27 → 17 points, but fewer sit it where rates were low: passes per young person did not converge |
| 10 kept | And at the end of 8th grade? | `en_mean_average`, difference | 1.02 → 0.99 |
| 11 new | Do the towns with the fewest modernised streets catch up? | `streets_modernised_share`, ratio, from 2006 | 3.9 → 2.4 |

**Cut (14):** two near-copies on GDP and jobs, two on own revenue and pensions, two single-place or single-date cards, six with noise or no trend, education spending per pupil (wrong today: break in 2018), ageing (told better over time). Dropped after testing: ambulance reach, poverty and higher education by region, tourist nights.

## Neighbours (Vecini): 5 proposed

| # | Question | Result |
|---|---|---|
| 1, opens first | Where do whole areas have few children? | I 0.41; low Vâlcea, Hunedoara, Olt; high Suceava, Brașov |
| 2 | Does registered unemployment change at the county line? | touching places differ 1.39 times more across a county line (usual 1.07), every year since 2010; the census shows another map |
| 3 | Where is the hospital far for a whole area? | I 0.65; Tulcea, Brăila, Mehedinți; no value for 509 places |
| 4 | Where are many people registered but not living there? | I 0.32; Neamț, Iași; crosses county lines |
| 5 | Does a high-pay county have high-pay neighbours? | no: I 0.07, no different from chance |

Reserve: rivers in good status, exam marks. Dropped: VAT money, investment, associations, firms, work by industry.

## Stand-outs (Ieșiri din tipar): 5 proposed, all counties

| # | Question | Result |
|---|---|---|
| 1, opens first | Where do people live longer than size and wealth suggest? | Vrancea, Bistrița-Năsăud above, Tulcea, Bacău below, every year or almost |
| 2 | Where are exam marks above or below expectation? | Galați, Suceava above, Dâmbovița, Caraș-Severin below; Brăila drops out once those who did not sit the exam are counted |
| 3 | Where are there more or fewer jobs than expected? | Covasna, Bihor above, Iași, Caraș-Severin below |
| 4 | Where are more or fewer people on sewers than expected? | Galați, Hunedoara above, Gorj, Dâmbovița below, 12 of 12 years |
| 5 | Where are there more or fewer doctors than expected? | Mureș, Olt above, Prahova, Dâmbovița below; counted where they work |

Reserve: pensions, pay, homes built. The municipal exam list is not fair to publish: 20-46 pupils a place, and other names every year.

## Relations: 5 proposed

| # | Question | Result (alone → others equal) |
|---|---|---|
| 1 | Deaths: a far hospital, few doctors, age or schooling? | distance +0.25 → +0.05, doctors +0.16 → +0.07, schooling -0.30 → -0.35, age +0.65 → +0.62 |
| 2 | Exam marks: the town hall's money, the classes or the adults' schooling? | money -0.01 → -0.03, class size +0.20 → +0.03, schooling +0.39 → +0.31 |
| 3 | A town hall's own money: schooling, or jobs and firms? | schooling +0.43 → +0.05, jobs +0.30, firms +0.27 |
| 4 | Local turnout: age, density, money or jobs? | money -0.05, jobs +0.08; age +0.33, density -0.38 |
| 5 | What goes with a longer life in the counties? | the list of everything, filtered to education, work, economy, housing, infrastructure |

Reserve: people moving in. Dropped: new homes, doctors by county and dropout (42 counties are too few for this mode: chance alone gives up to 0.31).

**How to offer examples in these three tabs:** the gallery of Gaps, with files `clusters.json`, `standouts.json`, `relations.json`. Fields as in `gaps.json` (id, title, question, indicator, level, lookFor, theme, caveats), plus `period` (Neighbours only), `direction` (Stand-outs), and `mode`, `others`, `categories` (Relations).
Over time needs places, a level and the grey lines in the format; its cards open only for the country today.

## Links found: 504 today

The rules were rebuilt outside the product and gave the same 504. Of the 300 county links outside the vote, 141 read well, 98 are odd pairs (hybrid cars × Saligny money), the rest are volunteers' maps, narrow age bands, one thing measured twice or data mostly on one value. Proposed rules:

- **A.** Counties: keep a link only from |ρ| ≥ 0.675, what chance needs among all the pairs tried. Removes 63 odd and 30 other weak links, but also 40 acceptable ones.
- **B.** Never test OpenStreetMap counts, population density or ten-year age bands; four more families of "the same thing".
- **C.** Not where over half the places have the same value, as Stand-outs already does.

Together 504 → 338, of which 34 county links still read as odd. B alone is refilled by weaker pairs.

## Correlation: 77 and 14 today

Reviewed last time, so changed only for a clear gain: 79 in 2D and 12 in 3D.

| What | Example | Why |
|---|---|---|
| new | Where jobs grew, did people stay? (counties, change 2008-2024) | +0.61, 0.45 to 0.62 in nine time windows, 0.59 at equal wealth and age. 25 counties gained jobs and lost people |
| new | Are exam marks higher where schools have more computers? (municipalities, 2025) | no: -0.04 (n 2,439). School equipment doubled from 2019 to 2025. It says nothing about how computers are used |
| replace `more-children-per-classroom-and-marks` | Do pupils get better marks in smaller classes? | the old one shows nothing (0.02); this one +0.21, the other way round, in 41 of 41 counties, +0.07 to +0.14 at equal size and schooling. Must not read as "bigger classes are better" |
| 3D to 2D | `education-roma-share-money-per-pupil-and-results-3d` | the third axis changes nothing (-0.08, -0.07); more places without it |
| 3D to 2D | `hard-minimum-income-and-unemployment` | hardly changes: 0.82 to 0.76 |
| cut | `who-pays-their-own-way`, `natural-change-two-series` | each asks what another example asks |

Failed: public services and wealth (dividing by the economy alone gives the same link), villages and cost, villages and sewers, children in placement and work abroad (the source warns against reading it as better or worse), teachers' grades (42 counties cannot carry a "no").

## Wrong or misleading on the site today

| What | Whose | Fix |
|---|---|---|
| Groups cannot group counties by region, though the docs promise it (`place-groups.ts` reads `parentId`; a county's region is in `memberOf`) | ours | read both; correct the test's fixture |
| Stand-outs holds size, wealth and age equal; its text and the place pages say size and wealth | ours | filter by the pack's `StandoutControlIds`, or change the words: owner |
| Family doctors (CNAS): 0 in Prahova 2022-Q2, Constanța 2022-Q4, Dâmbovița 2024-Q4; the national line includes one house only when it reports | ours | no value; a national sum of the 42 counties |
| Household gas, Tulcea town: 0 from 2022, where INS gives no figure | ours | no value |
| Firm results by county before 2021 leave out firms struck off since (54 % of filers have a county in 2008) | ours to say | a note |
| Education spending and own revenue share, 2018; own revenue, 2025 | method | mark the breaks |
| Resident population, 2022: new census base | method | a mark reaches many ratios: owner |
| Domestic violence, Nord-Vest 2025; interventions Brașov and Brăila 2024, Caraș-Severin and Călărași 2021-22 | source | withhold |
| Land register: Pișchia 4,125 % of its area lifts Timiș to 138 % (81 without it) and Romania to 55.8 % | source | withhold what is far above 100 %: owner |
| Employees by municipality: Vâlcea 2023, Suceava 2020, and years when INS moved whole counties by one percentage | source | a note; no examples on change by municipality |
| Causes of death 2025: cancer in Iași 1,881 → 275, "other causes" up in several counties | source | a note. The two examples that use 2025 hold in every year since 2017 |
| Census 2021 work by industry jumps at region borders | source | a note. The Carpathian story of Research 18 is not used |

## Ideas for later

- **The two the owner knows:** distance from a big city; places like yours. Both would answer questions no tab can today.
- **Views:** Over time with one indicator divided by another; sums over several years; change between two years beside the neighbours.
- **Indicators from data on hand:** road deaths per inhabitant; missing sewers in years of own revenue; floor area of lived-in homes per resident.
- **Asked by visitors, no source yet:** home prices and rents, nursery places, returned emigrants, old people living alone, clean air by town, internet coverage, what graduates earn.

Research 18 said 1,066 of 2,560 communes have no public library: that is none in both 2024 and 2025. In 2025 alone 1,196 had none, 967 of them with another kind of library.
