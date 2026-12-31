# 18 — Which correlations are worth showing (2026-12-31)

**Status: accepted by the owner on 2026-12-31 and applied** ([ADR-0144](../ADR/0144-fewer-examples-and-links-that-say-something-new.md)). The tables below are the proposal as approved. Applied, the list holds 91 examples, not 95:
four examples that were to get a better indicator would have become the same chart as another one, so they were merged into it (`small-places-spending-per-head` into own taxes and staff pay,
`money-saligny-where-pipes-are-missing-3d` into Saligny money and sewers, `exam-grades-and-jobs` and `hard-schools-per-child-exam-and-local-money` into exam marks and adults' education). Caveats that stated a result were reworded as
advice, because the site's texts ask and point. Before publishing, a second reader checked every claim in the texts against the data and the sources' notes (32 findings, all acted on, among them `where-women-outlive-men`, now both
sides of 2025: +0.70) and another edited the Romanian. The 2024 first-round example got the Hungarian share as third axis, as the 2025 ones have, so the candidates are treated alike. The stories for other tabs and the new views are not built.

Seventeen agents read the published data: four judged the 236 written examples, three tested fixed hypotheses, seven brainstormed (391 questions) and three tried to disprove the results
(two of them also combined ideas). ρ is the rank correlation; "held" keeps wealth, density and age (or the control named) equal. Places, never people; nothing here shows a cause.

## Summary

- **Stay:** 57 of the 236 examples. **Go:** 179. **New:** 38, three of them already added. The list would hold 95.
- **Other tabs:** 14 stories fit Groups, Over time or Gaps today. Seven groups of stories need a new view.

## Conclusions

1. **Work and schooling sort Romania's counties more than anything else**: București, Cluj and Timiș at one end, Vaslui, Botoșani and Teleorman at the other. Education × GDP is +0.89. Better educated counties did not grow faster afterwards (-0.05).
2. **The map of jobs has hardly moved since 1992 (+0.82); the map of age was redrawn (+0.26).**
3. **Distance to a large city matters for about 16 km.** Growth and families are there; doctors and classrooms did not keep pace.
4. **Built is not the same as used.** Sewers grew three times faster than the people connected.
5. **Firm investment and good living go together** (pay +0.77, jobs +0.85), but jobs were already there before it. Town-hall investment shows no link with later jobs or marks.
6. **Poorer counties did not get more EU money per inhabitant**, and counties with more EU money did not grow faster (+0.03). Saligny money did reach counties with fewer sewers (-0.72).
7. **The mayor's party.** "No investment where PSD ruled" is not supported: 817 lei per inhabitant a year in PSD places and 750 in PNL ones (2017-20), 1,267 and 1,384 (2021-24). With similar places compared, PSD ones invested about 6 % less in 2021-24 and no clear difference was found in 2017-20. State subsidies leaned to PSD mayors in 2017-19 (+29 %) and to PNL ones in 2025 (PSD -10 %). Counties with more PSD mayors are poorer, but were so in 2012, and their GDP grew as fast (+0.02). No corruption data exist by place, so nothing can be said on it.

## Data problem (marked as two breaks in the series, 2019 and 2023)

`ro-local-budget-per-capita/own_revenue_excl_income_tax_per_capita` is not comparable for communes in 2019-2022: the median place goes 279 (2018), 393, 408, 487, 571 (2022), 460 (2023). The county fund was very likely booked as own money in those years. The line of the county council's fund is almost empty in 2019-2022 and full from 2023.

## Stay (57)

| Theme | Question | Type | ρ | Change or caveat to add |
|---|---|---|---|---|
| education | Same pupils, four years later | 2D | +0.75 |  |
| economy | Richer counties, more new firms? | 2D | +0.73 |  |
| economy | Where are electric cars more common? | 2D | +0.66 |  |
| health | Are there more doctors in richer counties? | 2D | +0.80 | Doctors gather where many graduates live; at equal education, county wealth adds nothing. |
| health | Fewer family doctors, higher incomes? | 2D | -0.73 | Largely how they are paid: fewer doctors means more patients each, and so higher income for each doctor. |
| economy | Is unemployment lower in richer counties? | 2D | -0.59 |  |
| public-money | Do richer counties rely less on state money? | 2D | +0.78 | Own revenue here includes income tax shared out by the state; without it the link is weaker, 0.55 instead of 0.78. |
| public-money | Do small communes cost more per head? | 2D | -0.43 | better indicator; The link was much weaker in most earlier years, around -0.15; places with little own revenue look worst. |
| housing-environment | Ageing places, empty homes? | 2D | -0.47 |  |
| housing-environment | New homes where the jobs are? | 2D | +0.27 | A modest link; four in ten places completed no homes that year. |
| people | Do places that attract incomers have jobs? | 2D | +0.40 |  |
| two-sources | How many hospital beds: do INS and the ministry agree? | 2 sources | +0.99 | The ministry's table leaves out private hospitals; it has about 14% fewer beds. |
| people | Fewer children in richer counties? | 2D | -0.32 | A weak link that chance could give in one year, though it is negative in every year since 2014. |
| health | Far from a hospital, more deaths? | 2D | +0.25 | Older and smaller places explain about half; 509 places have no distance figure. |
| civic | Do older places vote more? | 2D | +0.40 |  |
| civic | Is turnout at local elections higher in small communes? | 2D | -0.64 |  |
| education | Are exam results different where many people are away? | 2D | +0.13 | Practically no link: 0.13, and 0.06 at equal size, age and local money. |
| two-sources | How many unemployed: do the agencies and the census agree? | 2 sources | +0.45 | The census found about twice as many unemployed as the agencies register. |
| two-sources | How many have their address here, and how many live here? | 2 sources | +0.99 |  |
| two-sources | How many family doctors: do INS and CNAS agree? | 2 sources | +0.98 | The insurance house counts only doctors paid for the whole quarter, about 70% of INS's number. |
| hard-questions | Does the state's money go where the need is? | 2D | -0.51 | Holds every year 2014-2024, weaker in the 2025 budgets (-0.32). |
| hard-questions | Little own revenue, more money from the state? | 2D | -0.07 | Own revenue here already contains state equalisation money; without it the answer is the same, almost no link. |
| hard-questions | Are the doctors where the older people are? | 2D | +0.09 | No link found, but 42 counties cannot rule out a moderate one. |
| hard-questions | Are exam marks higher in richer counties? | 2D | +0.53 | Adults' education explains it: at equal education, county wealth adds nothing. |
| economy | Do firms sell more per employee where there are motorways? | 2D | +0.69 | Firms count at their registered seat, and the link already existed in 2010, before many motorways opened. |
| two-sources | How many employees: do INS and the firms agree? | 2 sources | +0.75 | INS counts people where they work, the ministry where the firm is registered. |
| hard-questions | More unemployment, more minimum income beneficiaries? | 3D | +0.78 |  |
| hard-questions | Are exam marks higher where pupils come from nearby places? | 3D | +0.16 | better indicator;  |
| hard-questions | Which county councils receive more money: the poorer or the smaller ones? | 3D | -0.57 | The strength changes from year to year, from -0.30 to -0.69; Bucharest has no county council. |
| people | Do people move to where the jobs are? | 2D | +0.05 |  |
| civic | Do more older women vote in poorer counties? | 3D | -0.49 | The share among those who voted, not how many older women voted. |
| health | Are there as many family doctors' practices where more Roma live? | 2D | -0.03 | Places whose Roma count the statistics office hides are left out; a third of the others report zero. |
| education | Is there as much money per pupil where more Roma live? | 3D | -0.08 | Only the 2,036 places with a published Roma count and exam results; county and state school money is not included. |
| people | Roma by ethnicity, Romani by language: the same places? | 2D | +0.69 |  |
| people | Is 'no answer' a sign of people who aren't there? | 2D | +0.45 |  |
| two-sources | Do the statistics and the tourism register count the same beds? | 2 sources | +0.89 | The tourism register lists about a quarter more beds than INS counts. |
| public-money | Saligny money: to places without pipes or to sparsely populated ones? | 3D | +0.34 | better indicator;  |
| economy | Where firms employ more people, does the town hall have more money? | 3D | +0.49 | better indicator;  |
| housing-environment | Do places with many people away have empty homes? | 3D | +0.02 | better indicator;  |
| housing-environment | Where deaths exceed births, are there more homes per inhabitant? | 3D | -0.61 | Mostly ageing: at equal share of older people the link falls from -0.61 to -0.22. |
| people | Does farming hide unemployment? | 3D | +0.85 | Much of it separates regions and poorer counties; inside regions, at equal wealth, 0.25 remains. |
| two-sources | Are all pensioners over 65? | 2 sources | +0.92 |  |
| two-sources | How many older people: by census or by domicile? | 2 sources | +0.95 |  |
| two-sources | Living space per person: census or housing stock? | 2 sources | +0.93 | better indicator; The census counted 8% more homes, but eleven months later. |
| two-sources | How much farmland does a place have: by INS's land fund or by APIA? | 2 sources | +0.91 | better indicator; Land records from 2014 against farm blocks from 2025. |
| two-sources | How many firms per 1,000 people: statistics office or trade register? | 2 sources | +0.93 | The register holds about 2.5 firms for each one INS counts as active, and is two years newer. |
| two-sources | Births minus deaths: do Eurostat and INS give the same figure? | 2 sources | +0.95 | Eurostat divides by residents, INS by legal inhabitants, so INS shows a different rate for the same events. |
| safety-justice | Assaults and domestic violence: the same events, counted twice? | 2D | +0.80 | Both come from police records and can include the same cases. |
| safety-justice | Does more motorway mean fewer road injuries? | 2D | -0.16 | No link found; 18 of 42 counties have no motorway, and a moderate link cannot be ruled out. |
| education | Do places with more people in work also get better exam marks? | 2D | +0.31 | better indicator;  |
| education | Does the town hall's spending per pupil show in exam marks? | 2D | -0.01 |  |
| civic | Do counties that lose people abroad vote less, or does it only look that way? | 2D | -0.81 | Voter lists keep people who live abroad; counting voters per 100 residents halves the link, to -0.40. |
| health | Two death rates for the same county: why do they differ? | 2D | +0.90 |  |
| people | Does the town hall have less money where almost everyone was born there? | 2D | -0.45 | Own revenue here includes income tax shared out by the state; the link does not show which came first. |
| education | Do the children of newcomers go to school somewhere else? | 2D | -0.30 |  |
| economy | Smaller pensions in farming counties, or just in poorer ones? | 3D | -0.79 | County wealth explains part of it: at equal wealth the link falls from -0.79 to -0.47. |
| hard-questions | Do residence registrations jump before local elections? | 3D | +0.59 | Shows places, not why people registered; small communes account for part of it (0.47 at equal size). |

## Added already (3)

- Do more homes heat with wood stoves in poorer counties?
- Does Saligny money reach the counties with fewer sewers?
- Are more people connected to sewers in richer counties?

## New (35)

| Question | Compared | Level | Result | Caveat |
|---|---|---|---|---|
| Is the pay gap between women and men wider in richer counties? | GDP per inhabitant × Average net monthly earnings, women as % of Average net monthly earnings, men | counties | -0.53 | Average pay of all women and all men, not pay for the same job. |
| Did counties with more EU funds grow faster? | EU funds contracted per inhabitant × GDP per inhabitant | counties | +0.03 | No link found, but 42 counties cannot rule out a moderate one; funds counted to 2025 overlap the growth years. |
| Commute or leave: are fewer people absent where more workers commute? | Share of workers who commute × Absent population share (2021) | counties | -0.77 | Counts everyone missing from their legal address, whether abroad or elsewhere in Romania. |
| Is pay higher in the counties that export more? | Exports of goods ÷ Population by domicile × Average net monthly earnings | counties | +0.65 | County wealth explains part: at equal wealth the link falls from 0.65 to 0.43. |
| Longer lives: is it money or schooling? | Share of residents aged 10+ with higher education × Life expectancy at birth (county figures) (third axis: GDP per inhabitant) | counties | +0.67 | Education and wealth go together, and 41 counties cannot fully separate them; 0.37 remains at equal wealth. |
| Do more people die of accidents, poisoning and violence in poorer counties? | GDP per inhabitant × Deaths from external causes of injury and poisoning per 100,000 residents | counties | -0.49 | Region explains part of it (-0.34 inside regions); the sign is the same in every year since 2015. |
| Where mothers are younger, do more pupils drop out? | Mean age of women at childbirth × School dropout rate, primary and lower secondary | counties | -0.62 |  |
| Do poorer counties lose more pupils to dropout? | GDP per inhabitant × School dropout rate, primary and lower secondary | counties | -0.09 | No clear link, but 42 counties cannot rule out a moderate one. |
| Do more people from poorer counties work abroad? | GDP per inhabitant × Share of workers who work in another country | counties | -0.56 | Counts only residents who told the 2021 census they work abroad; people who had already left are missing. |
| Exam marks: adults' education, or town and village? | Share of residents aged 10+ with higher education × Mean final average (third axis: Population-weighted density) | municipalities | +0.39 |  |
| Did more extra voters come to the second round where more people have a job? | Employed share of residents × Turnout, presidential election, second round − Turnout, presidential election, first round | municipalities | +0.47 | True for May 2025, not a rule: in the 2019 presidential election there was no such link (0.05). |
| Do fewer people vote where many are away, once voters are counted per resident? | Absent population share (2021) × Voters who voted, parliamentary election as % of Resident population (census 2021) | municipalities | -0.05 | Voters are counted where they vote, residents are from the 2021 census; the figure is approximate. |
| Do more residents vote in richer counties? | GDP per inhabitant × Voters who voted, presidential election, first round as % of Resident population (census 2021) | counties | +0.62 | Voters are from 2025, residents from the 2021 census; people voting away from home count where they vote. |
| Does the local vote draw more people than the parliamentary one where the mayor has fewer allies in the council? | Council seats held by the mayor's party × Turnout, local elections − Turnout, parliamentary election (third axis: Population by domicile) | municipalities | -0.30 | Places with an independent mayor, or a mayor's party without a council list, are left out. |
| Did the 2025 run-off split along the education of the place? | Share of residents aged 10+ with higher education × Share of valid votes for Nicușor Dan, presidential election, second round (third axis: Share of residents, ethnicity Hungarian (census 2021)) | municipalities | +0.36 | Describes places, not how any group voted; 474 places with hidden census counts are left out. |
| Did the leader of the annulled 2024 first round do better where fewer adults have higher education? | Share of residents aged 10+ with higher education × Share of valid votes for Călin Georgescu, presidential election, first round | municipalities | +0.02 | Describes places, not how any group voted. |
| And the leader of the 2025 first round? | Share of residents aged 10+ with higher education × Share of valid votes for George Simion, presidential election, first round (third axis: Share of residents, ethnicity Hungarian (census 2021)) | municipalities | -0.25 | Describes places, not how any group voted; weaker once the Hungarian share is held (-0.14). |
| How many pupils finish 8th grade and do not sit the exam? | GDP per inhabitant × pupils present as % of 8th-grade graduates | counties | 10.4 % in 2025; Brăila 23.5 %, București 3.5 % (2023-25) | The exam is not compulsory; not sitting it is not leaving school. |
| Did family doctors follow the families into growing communes? | Population change 2015-25 × residents per family doctor | municipalities | +0.31; 2,139 → 4,055 residents per doctor where communes grew over half | People may keep a doctor in the city. |
| Do pupils get lower marks where several grades share a class? | Share of mixed-grade classes × exam marks | municipalities | -0.21, 38 of 41 counties, every year 2018-26 | Small difference; places that dropped mixed classes did not improve more. |
| Where do women outlive men by most years? | Deaths from digestive diseases × women minus men, life expectancy | counties | +0.78, +0.67 held; Brăila 8.9 years, Timiș 5.0 | A pattern between counties, not a cause. |
| Do disability allowances follow age? | Share aged 65+ × adults with a disability allowance, % of residents | counties | +0.39; Mehedinți 82 per 1,000, Dolj 22 | Age explains only a part; the figures do not say why. |
| Are homes for older people where older people live? | GDP per inhabitant × care-home places per older resident | counties | +0.43 with GDP; -0.24 with the share aged 80+ | Licensed places, not people in them. |
| Are there fewer women than men where more people farm? | Workers in farming × women per 100 men | municipalities | -0.40, 40 of 41 counties | By registered address. |
| Are there more women than men where more adults are graduates? | Higher education 2011 × women per 100 men | municipalities | +0.47; +0.81 among towns | By registered address. |
| Did marks fall where children grew faster than classrooms? | Change in children per classroom × change in marks | municipalities | +0.02: no | Children are counted by address, pupils at the school. |
| In how many places do own taxes not cover the staff? | Population × staff pay as % of own revenue without income tax | municipalities | 2,672 of 3,181 places in 2025 | Not for 2019-2022 (see "Data problem"). |
| Where is more farmland subsidised than all the land in the register? | Area declared to APIA × area registered in the cadastre | municipalities | 1,313 of 3,181 places | Dates 18 months apart; paper titles are legal. |
| Did state gas money go where homes burn wood in stoves? | Homes with a wood stove × Saligny gas money per inhabitant | counties | +0.79 (arithmetic alone: +0.38) | Money promised, not pipes laid. |
| Were the oldest counties of 1992 also the oldest in 2026? | Share aged 65+, 1992 × 2026 | counties | +0.26: the map was redrawn | By registered address. |
| Did the counties with most jobs in 1992 keep their lead? | Employees per 1,000, 1992 × 2024 | counties | +0.82: yes | Jobs are counted at the workplace. |
| Are there more pensioners than employees in poorer counties? | GDP per inhabitant × pensioners per employee | counties | -0.75; 25 of 42 counties above one | People working abroad and the self-employed are not counted. |
| Do town halls live more on state money where pensioners outnumber employees? | Pensioners per employee × own revenue share | counties | -0.84; -0.66 without income tax | Part of it is built in. |
| Does protected nature cost a commune money? | Natura 2000 share × own revenue without income tax | municipalities | no difference: +6 lei on 600 against similar communes | Jobs could still be up to a sixth lower. |
| Do people move to places with better exam marks? | Exam marks 2018 × net migration 2024 | municipalities | -0.07: no | Not known close to large cities (174 places only). |

## Stories for the other tabs, possible today (14)

| Question | Where | Result |
|---|---|---|
| Which communes have no family doctor? | Groups, by size | 288 communes, about 485,000 registered people |
| Which communes lost their public library? | Over time | 1,066 of 2,560 with none; Constanța 78 %, Vâlcea 7 % |
| Who is registered but does not live there? | Over time | Vaslui town: 131,722 registered, 63,035 at the 2021 census |
| Sewers grew. Did the people connected? | Over time | 2016-25 without București: network +64 %, people +22 % |
| Are large cities now older than their rings? | Over time | 0 of 11 in 1992, 11 of 11 since 2021 |
| When did moves turn from town to commune? | Over time | 1996-1998 |
| What does it cost to run a town hall, by size? | Groups, by size | 2,301 lei per inhabitant under 1,000 people, 508 above 50,000 |
| Is the money gap between county seats and communes closing? | Gaps | 3.6 times in 2007, 1.7 in 2025 |
| Small towns against communes of the same size | Groups, town or commune | 162 against 82 employees per 1,000; population -8.9 against -0.8 % |
| Is the old border along the Carpathians still visible in work? | Groups, by region | 30 against 16 % of workers in industry across the line |
| On what do counties grow alike, and on what apart? | Gaps | pay unchanged; doctors and dropout apart |
| Which places have more employees than in 1992? | Over time | 4 counties |
| Did family doctors follow people out of the cities? | Over time | within 10 km of a large city: 1,856 → 3,494 people per practice, 2005-25 |
| Have small towns become older than similar communes? | Groups, town or commune | 10.3 against 11.7 % in 1992, 18.1 against 15.5 % in 2026 |

## Stories that need a new view

| View | What it would show |
|---|---|
| Distance from a large city | Growth stops at about 16 km; families, sewers, stations, doctors by distance |
| Places like yours | A municipality against the 20 most similar ones; marks above expectation (Galați, Prahova, Cluj, Suceava, Brăila above in all 32 test versions, Mehedinți and Timiș far below) |
| Rates pooled by group | Infant deaths 8.2 against 3.5 per 1,000 births by share of people in work, not closing; no difference by public water |
| What a commune lacks | 141 communes with 40,700 people aged 65+ have no family doctor, no pharmacy and no licensed service |
| Years since the start | A new water pipe: 2 m³ per person in year 0, 10 in year 4, 16 in year 10 |
| Counties by year | Maize 34 % below normal with 10-20 extra hot days |
| Pipes without sewers | 1,577 places in 2010, 1,113 in 2025 |

## Links found (542 links)

- Religion, ethnicity and mother tongue: only against votes, education, health, infrastructure, social services and public money. Removes 13. Read the indicator's sensitivity, not the category.
- One link per family of near-copies (domicile and resident population, age bands, median and mean, men and women, euro and EU share).
- Leave a link out when one control removes more than half of it.
- Never test: shops, fuel stations, noise, crop yields, two natural features against each other.

## Go (179)

| Theme | Question | Type | ρ | Why |
|---|---|---|---|---|
| public-money | Higher own revenue, more public contracts? | 2D | +0.09 | Contract value per inhabitant jumps from year to year; rho 0.09, nothing to learn from one year. |
| public-money | Is Saligny money paid where more was allocated? | 2D | +0.46 | Same programme on both axes; dividing by the same population alone gives about 0.42 of the 0.46. |
| public-money | Do PNDL II and Saligny go to the same municipalities? | 2D | +0.44 | Shared population denominator: shuffled amounts give rho 0.46, the real ones 0.44. |
| public-money | Does EU money per inhabitant follow own revenue? | 2D | +0.28 | part of it is arithmetic |
| public-money | Is EU money paid where more was contracted? | 2D | +0.90 | Paid is part of contracted; 0.90 is true by definition. |
| public-money | Does PNRR money per inhabitant go where own revenue is small? | 2D | +0.09 | half the places, close to zero |
| public-money | Do PNRR charging stations follow the cars? | 2D | +0.11 | Few stations, one programme, rho 0.11; no lesson. |
| housing-environment | Is more timber cut per hectare in richer counties? | 2D | -0.31 | Weak (rho -0.31, held -0.25); mountain and plain forests differ, wealth teaches little. |
| safety-justice | More cars, more road accidents? | 2D | -0.06 | no clear pattern |
| health | More family doctors, more emergencies? | 2D | +0.31 | No question behind it; 0.31 falls to -0.05 with the controls held. |
| health | More older people, more deaths from heart and vessel disease? | 2D | +0.46 | Obvious: crude death rates follow age (partAll holds ageing, so its -0.03 is over-control). |
| housing-environment | More farmland, more fires seen by satellite? | 2D | +0.06 | unstable between years |
| economy | Richer counties, more cars? | 2D | +0.84 | Obvious; the electric-car question carries the same wealth link and says more. → Where are electric cars more common? |
| people | Are villages older than towns? | 2D | -0.43 | mostly size of place |
| health | More older people, more deaths? | 2D | +0.67 | Obvious: age drives crude death rates, 41 of 41 counties. |
| education | Are exam marks higher in towns than in villages? | 2D | +0.26 | only the largest towns |
| public-money | Does tourism fill local budgets? | 2D | +0.25 | modest, only places with lodging |
| housing-environment | Are new homes going up in flood zones? | 2D | +0.06 | A share of a commune's area cannot say where in the commune the homes were built. |
| public-money | Does the state top up where own revenue is low? | 2D | -0.69 | County -0.69 falls to -0.21 between municipalities; the municipality question is the real one. → How much of 'own revenue' is the town hall's own? |
| health | More health spending, more hospital beds? | 2D | +0.48 | Near by definition: town halls and county councils spend on health where they own hospitals. |
| education | More money per pupil, better results? | 2D | +0.14 | Same question with 42 counties; the municipality version has 2,444 places. → Does the town hall's spending per pupil show in exam marks? |
| education | Baccalaureate: 8th-grade results or county wealth? | 3D | +0.75 | Wealth as Z changes nothing: 0.75 to 0.77. → Same pupils, four years later |
| economy | Electric cars: wealth or car ownership? | 3D | +0.66 | Cars per resident weaken but do not replace wealth (0.66 to 0.45); the 2D says it. → Where are electric cars more common? |
| health | Doctors: wealth or cities? | 3D | +0.80 | Z barely changes it: 0.80 to 0.71. → Are there more doctors in richer counties? |
| economy | Unemployment: does age matter too? | 3D | -0.59 | Age changes nothing: -0.59 before and after. → Is unemployment lower in richer counties? |
| education | Is the town–village exam gap about money? | 3D | +0.26 | replaced by adults' education and marks |
| housing-environment | Empty homes: ageing or holiday homes? | 3D | -0.42 | Tourist nights change nothing: -0.42 stays -0.42. → Ageing places, empty homes? |
| education | Fewer pupils: did the schools stay? | 2D | -0.17 | 85% of places kept the same number of units 2015-2025: a table, not a scatter. |
| health | Older counties, more hospital beds? | 3D | +0.30 | 0.30, Z 0.22, held 0.10, 0.23 without Bucharest and Ilfov. |
| health | Are older places farther from a hospital? | 2D | +0.06 | 83% zeros; with mean distance only 0.13, and -0.01 holding density. |
| people | Weak own revenue, people leaving later? | 2D | +0.08 | 0.08; same message as people-jobs-in-town-and-moving, on a single year of revenue. |
| public-money | EU projects first, sewers later? | 2D | +0.03 | One budget year against ten years of pipes, 42% zeros, rho 0.03; the measure cannot answer. |
| housing-environment | New homes: do jobs or density matter? | 3D | +0.27 | Density barely moves it: 0.27 to 0.22. → New homes where the jobs are? |
| housing-environment | Do more tourists come where nature is protected? | 2D | +0.20 | weak |
| housing-environment | Do places with flood zones lose more people? | 2D | +0.10 | 0.10 falls to 0.00 with controls; the flood question is better asked of new homes. |
| health | More family doctors, fewer infant deaths? | 2D | +0.04 | One year of infant deaths is mostly chance; pooled 2015-2025 gives -0.23, held -0.02. |
| health | Larger local health budgets, more specialist doctors? | 2D | +0.40 | Two unrelated payers; follows wealth, already shown by doctors-and-prosperity. |
| two-sources | How many schools: do the ministry and OpenStreetMap agree? | 2 sources | +0.28 | Only shows OpenStreetMap is incomplete: median ratio 0.38, 1,664 places with none mapped. |
| two-sources | How many hospitals: do INS and OpenStreetMap agree? | 2 sources | +0.69 | About 90% zeros and counts of one or two; differences are small-number noise. |
| two-sources | How many pharmacies: do INS and OpenStreetMap agree? | 2 sources | +0.45 | only shows missing mapping |
| safety-justice | More thefts where people live close together? | 2D | +0.24 | Too weak: dividing by population alone gives about 0.28, and only recorded thefts are counted. |
| safety-justice | More unemployment, more convictions? | 2D | -0.11 | no clear pattern |
| safety-justice | More offences solved, more convictions? | 2D | +0.03 | years do not match |
| safety-justice | More unemployment, more reported domestic violence? | 2D | +0.35 | It only separates regions: inside them nothing remains, and only reported cases are counted. |
| people | Do poorer counties lose more people abroad? | 2D | -0.03 | replaced by work abroad |
| people | Did people stay where the jobs are? | 2D | +0.15 | Same question, 0.15, held 0.07, and domicile hides those who left. → Do people move to where the jobs are? |
| people | Are poorer counties shrinking faster? | 2D | +0.17 | no clear pattern |
| health | Deaths: distance to a hospital, or age? | 3D | +0.25 | Age as Z changes nothing: 0.25 to 0.26. → Far from a hospital, more deaths? |
| health | More doctors, fewer deaths? | 2D | -0.45 | mostly wealth |
| health | Is infant mortality lower in richer counties? | 2D | +0.01 | Yearly ranks repeat at only 0.37 to 0.50; needs a pooled rate (GDP -0.24, held -0.10). |
| economy | Richer counties, higher pensions? | 2D | +0.79 | The 3D example holds this pair and adds farming, which changes the answer. → Smaller pensions in farming counties, or just in poorer ones? |
| economy | Are farming counties poorer? | 2D | -0.71 | Near definition: farming adds little value per worker, so GDP is lower. |
| civic | Lower turnout where many are away? | 2D | -0.34 | replaced by voters per resident |
| civic | Turnout: do people away or age matter? | 3D | -0.34 | Age does not change it: -0.34 becomes -0.36. → Lower turnout where many are away? |
| civic | Higher turnout where own revenue is higher? | 2D | +0.36 | true in 2024 only |
| public-money | Does more state money go where unemployment is higher? | 2D | +0.14 | 0.14, and 0.05 with controls. |
| housing-environment | Empty homes where people left? | 2D | +0.34 | Ageing explains it: at equal share of older people in 2011 the link falls from 0.34 to 0.09. |
| housing-environment | More hot days ahead for older places? | 2D | +0.17 | Same heat-and-age question, weaker (0.17), no pattern inside counties. → Future heat waves: where more older people live? |
| two-sources | How many births: do INS and Eurostat agree? | 2 sources | +0.99 | Same address-against-residence gap, less visible than in natural change. → Births minus deaths: do Eurostat and INS give the same figure? |
| safety-justice | Convictions: unemployment or wealth? | 3D | -0.11 | GDP changes nothing: -0.11 to -0.03, both nil. → More unemployment, more convictions? |
| hard-questions | State money: poorer counties, or less urban ones? | 3D | -0.51 | Same question; density lowers it to -0.35 but does not change the answer. → Does the state's money go where the need is? |
| hard-questions | Do poorer counties invest more? | 2D | -0.66 | Poorer counties do not invest more per inhabitant; investment is only a larger slice of smaller budgets, and EU projects are left out. |
| hard-questions | Far from a hospital, more infant deaths? | 2D | +0.56 | Unstable: +0.15 (2024) to +0.60 (2016); 13 counties missing from the distance data. |
| hard-questions | Are cars older in poorer counties? | 2D | -0.26 | Weak: -0.26, controls -0.17. |
| hard-questions | Domestic violence: unemployment or departures? | 3D | +0.35 | Same X, Y and years as the 2D; departures change nothing (0.35 to 0.33). → More unemployment, more reported domestic violence? |
| hard-questions | Where local budgets get more state money, do more people vote? | 3D | +0.39 | Size of the place, not money: +0.39 falls to +0.11 holding population. |
| hard-questions | More pupils per teacher, better results? | 3D | +0.36 | A town effect: at equal density the link falls from 0.36 to 0.10, and chance alone often gives 0.36. |
| economy | More firms, more money in the local budget? | 2D | +0.55 | Same question; employees and own revenue without redistribution measure it better. → Where firms employ more people, does the town hall have more money? |
| economy | New firms where jobs are scarce? | 2D | -0.65 | -0.65 falls to -0.30 once GDP is held: it is the wealth pattern again. → Richer counties, more new firms? |
| economy | Sole traders: more common in the countryside? | 2D | -0.37 | Robust (-0.37, 40 of 41) but dull: the legal form of small firms in thinly populated places. |
| economy | Older places, more sole traders? | 3D | +0.18 | Vanishes with density: 0.18 to 0.04. |
| economy | Where firms are old, is the population falling? | 2D | -0.29 | weak, ageing explains part |
| economy | Where unemployment is higher, do more firms make a loss? | 2D | -0.62 | The pattern mostly separates regions and richer from poorer counties; little remains inside regions at equal wealth. |
| economy | Do firms work where they are registered? | 2D | +0.92 | Nearly the same thing counted twice; 0.92 teaches little. |
| economy | Do more firms open where people move in? | 2D | +0.26 | Both axes per inhabitant; firm age tells the same story without the shared denominator. → Where firms are old, is the population falling? |
| two-sources | How many people work in firms: do INS and the firms agree? | 2 sources | +0.98 | Counties mostly agree (0.93, 67% within 10%); the municipal version teaches more. → How many employees: do INS and the firms agree? |
| civic | Two rounds, same places? | 3D | +0.87 | Obvious: the same electorate two weeks apart, +0.87. |
| civic | First rounds of 2024 and 2025: high turnout in the same places? | 2D | +0.91 | Obvious habit: +0.91. |
| civic | European and presidential votes: high turnout in the same places? | 2D | +0.66 | Obvious habit: +0.66; nothing to learn. |
| civic | Turnout: does the local budget or age matter? | 3D | +0.21 | Same X, weaker election: +0.21, +0.16 holding age. → Higher turnout where own revenue is higher? |
| civic | One day, two ballots: did people take both? | 2D | +0.64 | Same day, same two ballots; the gap is the real question. → Yes to the European ballot, no to the referendum one? |
| civic | Do towns or villages vote more? | 2D | -0.23 | Same question, weaker: -0.23, controls -0.11. → Is turnout at local elections higher in small communes? |
| hard-questions | Many minimum income beneficiaries, little own revenue for the county? | 3D | -0.65 | County wealth on both axes: -0.65 falls to -0.24 holding GDP. |
| hard-questions | Higher pensions, fewer minimum income beneficiaries? | 2D | -0.41 | Only county wealth: -0.41 turns to +0.19 under controls. |
| hard-questions | More farm work, more minimum income beneficiaries? | 2D | +0.65 | Weaker half of the same question: +0.65, controls +0.34. → More unemployment, more minimum income beneficiaries? |
| hard-questions | District heating: does age or density matter? | 3D | +0.13 | 81% zeros; no pattern to learn from. |
| hard-questions | More gas pipes, more EU projects? | 3D | -0.19 | Coincidental pair; -0.19, 29% zeros. |
| hard-questions | More land registered, more EU projects? | 2D | +0.07 | Coincidental pair; +0.07, 39% zeros. |
| hard-questions | Where many firms open, do many close? | 3D | +0.46 | Obvious: more firms, more of both. |
| hard-questions | Infant deaths: distance to a hospital or local budget? | 3D | -0.14 | 81% zeros in one year; -0.14 is noise of small places. |
| hard-questions | Where the county council spends more on health, are there more hospital beds? | 3D | +0.00 | sign changes between years |
| hard-questions | Are supermarkets where the money is, or where the people are? | 3D | +0.14 | 64% zeros; sign holds in only 24 of 41 counties. |
| hard-questions | Is turnout different where there are more minimum income beneficiaries? | 3D | -0.20 | replaced by voters per resident |
| people | How do births and deaths balance where the population is older? | 2D | -0.70 | Near by definition: older places have more deaths and fewer births. |
| people | Older places, fewer weddings? | 2D | -0.27 | Obvious, and -0.08 with the controls held. |
| people | Where there are many marriages, are there many divorces too? | 2D | +0.09 | 0.09, 21% zeros, nothing to learn. |
| health | Where a larger share of hospitals is accredited, are there more beds too? | 2D | -0.18 | The accredited share counts 'reduced confidence' too; -0.18 says nothing. |
| health | Where there are family doctors, are there pharmacies too? | 3D | +0.08 | 0.08 and Z changes nothing (0.10); 36% have no pharmacy. → Are there more pharmacies where more older people live? |
| health | Are there more pharmacies where more older people live? | 2D | -0.06 | a third of places have none |
| education | Exam marks: do they go with the number of schools or with local money? | 3D | +0.12 | 49% zeros on a map-based count; 0.12, held 0.04. |
| education | Where there are more schools, do more candidates pass the baccalaureate? | 2D | +0.02 | School counts from the map; 0.02 and no real question. |
| economy | Do more firms leave the register where many are sole traders? | 2D | +0.15 | 0.15, only 29 of 41 counties. |
| economy | Do more firms leave the register where the motorway passes? | 2D | +0.13 | 92% of municipalities have no motorway; no plausible question. |
| economy | Do farming areas have more sole traders? | 3D | +0.07 | 0.07 to 0.09; nothing there. |
| economy | Where many firms are born, do many also disappear? | 3D | +0.34 | Unstable: birth and death rates give 0.52, 0.09, 0.45, 0.17 in 2021 to 2024. |
| economy | Do young firms last longer in richer counties? | 2D | +0.06 | no clear pattern, small sample |
| economy | Where there are more charging stations, are there more electric cars? | 2D | +0.39 | 0.39 falls to 0.26 with controls; volunteer-mapped stations are a weak measure. |
| economy | Do tourists spend more nights in richer counties? | 2D | +0.65 | Rho 0.65 but Pearson only 0.30; the tourism and budgets example asks the more useful question. |
| public-money | Where more tap water is supplied, are there more EU projects? | 2D | +0.03 | No sensible question links the two; 0.03. |
| public-money | Do county councils with many EU projects also invest more? | 2D | -0.40 | Two slices of one budget: a larger one leaves less for the other. |
| public-money | Where there were more EU projects, are more streets modernised? | 2D | +0.08 | 319 towns, 0.08, 13 of 19 counties. |
| housing-environment | Did towns with district heating keep their residents? | 2D | -0.06 | 74% of towns are zero; nothing there (-0.06). |
| housing-environment | Future heat waves: where more older people live? | 3D | +0.29 | It only separates parts of the country: inside counties there is no link at all. |
| housing-environment | Are the counties projected to be warmest also the oldest? | 2D | +0.12 | No pattern at 42 counties (0.12); same question. → Future heat waves: where more older people live? |
| housing-environment | Do people move to where there is space, or where the town hall has more money? | 3D | +0.27 | modest |
| housing-environment | Do towns with more money have more green space? | 2D | +0.21 | weak, town size explains part |
| housing-environment | Do more tourists come where there is forest? | 2D | +0.24 | Mountains attract tourists; land use dates from 2014. |
| housing-environment | Do more tourists come where there are protected areas? | 2D | +0.19 | Same pair, one year earlier. → Do more tourists come where nature is protected? |
| housing-environment | Do cities with more money run more public transport? | 2D | +0.32 | Shared denominator: shuffled totals give 0.30, observed is 0.32. |
| hard-questions | Where many people are away, do young men still vote at home? | 3D | -0.17 | Weak (-0.17); voters by age against other topics is what the owner rejected. |
| civic | Do more young women vote in local elections where the town hall has more revenue? | 2D | -0.20 | Weak (-0.20); a narrow group against an unrelated measure. |
| hard-questions | Do young men still vote in counties that lose people abroad? | 2D | -0.20 | Weak (-0.20), Pearson +0.07. |
| civic | Where many people have moved in, do more young women vote? | 2D | -0.05 | Nothing: -0.05. |
| civic | Do more young men vote in towns or in villages? | 2D | +0.07 | Nothing: +0.07, 22 of 41 counties. |
| hard-questions | More names on the list than people living there? | 2D | +0.99 | Two counts of size, +0.99; the ratio shows what matters. → How many names on the list for each resident? |
| civic | How many vote, compared with how many really live there | 3D | +0.94 | Counts against counts (+0.94); its question needs the ratio, now the new Y there. → Lower turnout where many are away? |
| civic | Who came back for the second round? | 3D | +0.36 | same as the new 2D form |
| hard-questions | Where more state money comes in, do fewer people vote in the second round? | 3D | +0.10 | Weak and hard to read: +0.10, -0.22 holding round one. |
| hard-questions | The 2018 referendum: did more people vote where more state money comes in? | 3D | +0.32 | Money is not the question of that referendum; +0.32, +0.23 holding age. |
| civic | Two referendums a year apart: did the same places turn out? | 2D | -0.05 | different questions, different voters |
| civic | Where did turnout not rise after the pandemic election? | 2D | +0.80 | Obvious habit: +0.80. |
| two-sources | June 2024, two ballots in one day: was turnout the same? | 2 sources | +0.99 | True by design: 99% of places within 10%; nothing to learn beyond a few oddities. |
| civic | Where more residents were born abroad, do fewer people vote? | 3D | -0.70 | Born abroad stands for emigration: -0.70 falls to -0.10 holding it. → Do counties that lose people abroad vote less, or does it only look that way? |
| civic | Out for the mayor, but not for Parliament? | 3D | +0.61 | same as the new form |
| hard-questions | State money where more Roma live: does the number of children matter? | 3D | -0.18 | At equal population almost nothing remains: it reflects how large the places are. |
| public-money | Did the Saligny money reach the Hungarian-majority places too? | 2D | -0.13 | 61% zeros; -0.13 becomes -0.03 once population is held: size, not ethnicity. |
| education | Are there fewer pupils per teacher where more Hungarians live? | 2D | -0.50 | rests on a few counties |
| health | Infant deaths, Roma residents and doctors: which goes with which? | 3D | +0.19 | 0.19, one noisy year of infant deaths, on a sensitive subject. |
| housing-environment | Are the hottest places the oldest? | 2D | +0.12 | One hot summer; sign flips inside counties (11 of 41). → Future heat waves: where more older people live? |
| housing-environment | Do colder places burn more gas? | 3D | +0.03 | Gas is divided by all inhabitants, connected or not, so this shows who has gas, not who burns more. |
| housing-environment | Do colder towns distribute more district heat? | 2D | -0.12 | 81% of towns distribute no heat; -0.12. |
| public-money | Saligny money: shared by inhabitant or by commune? | 2D | -0.69 | Dividing money by population gives this curve by itself. Total money shows it better: large places got about twice as much. |
| hard-questions | Is it harder to find work far from a hospital? | 3D | -0.34 | Distance to a hospital only stands for being rural: -0.34, controls -0.14. |
| housing-environment | Do tourists go where the archaeology is? | 2D | -0.07 | Nothing (-0.07) and nobody would base a decision on it. |
| people | Do more people from elsewhere live in the warm lowlands? | 2D | -0.22 | Coincidence of geography: -0.22, only 29 of 41 counties. |
| hard-questions | Do more people emigrate from places with protected areas? | 3D | +0.01 | Coincidental pair; +0.01. |
| public-money | How much of 'own revenue' is the town hall's own? | 2D | +0.84 | Zero nationally hides a real pattern: inside most counties, places with less own revenue get more equalisation money. |
| hard-questions | Did state subsidies go to other places when the government changed? | 2D | +0.22 | Misleading: any two years apart give +0.12 to +0.35, with or without a change of government. |
| hard-questions | Did more Saligny money go where people turn out for their mayor? | 3D | +0.54 | explained by size |
| hard-questions | Do town halls sign bigger contracts in an election year? | 2D | -0.12 | The question is about a rise in level; a correlation of two years (-0.12) cannot answer it. |
| hard-questions | Did more firms appear where PNDL money went? | 2D | -0.14 | nothing left at equal size |
| public-money | Do places used to EU projects get more PNRR money? | 2D | +0.07 | Same answer, no pattern (0.07); one PNRR non-pattern is enough. → Does PNRR money per inhabitant go where own revenue is small? |
| economy | Do firms keep making losses in the same places? | 2D | +0.40 | The same indicator two years apart. |
| public-money | Do state subsidies go where there are more minimum income beneficiaries? | 2D | +0.43 | 0.43 halves to 0.21 with controls; subsidies jump from year to year. |
| people | Where has the population aged most? | 3D | +0.69 | mostly size of place |
| housing-environment | Why does living space per person differ between sources? | 3D | +0.93 | The gap is the population gap again (rho 0.98 between the two ratios). → How many have their address here, and how many live here? |
| public-money | Do transfers follow the places where deaths outnumber births? | 3D | -0.29 | Age explains it: -0.29 to -0.08. |
| hard-questions | Are more children born where the town hall has more money? | 3D | -0.04 | Crude birth rate mostly follows age (-0.50); the fertility example asks it better. → Fewer children in richer counties? |
| civic | Do emigrants stay on the voter lists? | 3D | -0.35 | Same question, weaker: -0.35 with 21% zeros. → Do counties that lose people abroad vote less, or does it only look that way? |
| economy | Registered and census unemployed: the same picture? | 3D | +0.68 | same as the two-source check |
| health | Do counties farther from a hospital lose more people, once age is taken into account? | 3D | +0.50 | Thirteen of 42 counties have no figure, among them Constanta, Iasi and Suceava, so this is not a national picture. |
| education | Fires and the baccalaureate: do they have anything in common? | 3D | -0.62 | Reads as a joke pair; both stand for rural hardship, shown better by adults' education. |
| hard-questions | Do counties with fewer firms lose more people to injury and poisoning? | 2D | -0.64 | same as deaths by accidents and county wealth |
| safety-justice | Do thefts and assaults happen in the same counties? | 3D | +0.20 | arithmetic alone gives as much |
| education | Do remote places get lower exam marks, or is it only that few people live there? | 3D | -0.33 | Hospital distance is an odd stand-in; density takes -0.33 to -0.19. |
| health | Does 'share of hospitals accredited' say anything about deaths? | 3D | +0.00 | The accreditation share is no measure of quality; 0.00. |
| economy | Do denser places have more money per inhabitant? | 2D | -0.23 | -0.23, population sits in both axes; no clear question. |
| public-money | Who gets more state money per inhabitant: small places or sparsely populated ones? | 3D | -0.50 | Headcount is the denominator; same lesson as the grant example. → Saligny money: shared by inhabitant or by commune? |
| hard-questions | Did the register grow where the census found people missing? | 2D | -0.02 | Technical question, no pattern: -0.02. |
| public-money | After EU projects at the town hall, do local firms employ more people? | 2D | -0.02 | same as the new EU funds and growth question |
| health | The first pandemic year: did deaths rise more where more people are employees? | 2D | +0.48 | Not special to the pandemic: measured against 2015-2019, the same link holds in 2022 and 2023. |
| health | Did older counties see deaths jump more in 2021? | 2D | -0.10 | weak |
| health | Pandemic deaths: density or age? | 3D | +0.05 | 0.05, Z 0.02; small communes are noise. → Did older counties see deaths jump more in 2021? |
| people | Did the places people left age faster? | 2D | -0.15 | weak |
| people | Did emigration counties age faster? | 2D | +0.24 | 0.24 with 42 counties, on registered emigration, which misses most who left. |
| economy | Are firm jobs spreading to places that had few? | 3D | -0.53 | Growth measured from a low base; the starting level sits in both axes; density changes nothing. |
| public-money | Did own revenue per inhabitant grow more where people leave? | 2D | -0.12 | -0.12, 26 of 41 counties; one migration year against ten years. |
| civic | Yes to the European ballot, no to the referendum one? | 2D | -0.17 | Too weak: inside counties it is -0.08, and -0.05 at equal size, age and local money. |
| hard-questions | How many names on the list for each resident? | 2D | +0.82 | Both sides compare legal with actual residents, so they must rise together; use it only to explain turnout figures. |
