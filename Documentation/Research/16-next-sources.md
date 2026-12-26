# Research 16: next datasets, 268 → 304 (2026-12-26)

Which official sources connect what the app already has? Six search agents, two independent checkers, then a second search for politics and energy.
**Built on 2026-12-26: the datasets marked *built* below, the extensions of §2, its next candidates except LEADER groups, and §3's warnings.** The reserve of §2 is a plan. Every file named was opened on 2026-12-26 unless marked *unverified*. Owner's decisions of 2026-12-26:

- Order: **economy, politics, energy, then the rest**. Inside each group, openly licensed data first.
- The number of datasets has no limit (it was 300-305).
- Sources whose sites say "all rights reserved" may be used, with their terms recorded, after the open ones.

A candidate qualified only if it links existing datasets: it groups places (bridge), fills a missing step (chain), turns a length or a count into
people reached (reach), or gives a missing denominator.

Licence short forms: **INS** = INS reuse terms (Research 01); **Eurostat** = reuse with the source named; **none stated** = O16 applies;
**reserved** = the site reserves all rights. "Checked" = 1 a second agent tried to refute it; 2 read once, in the second search.

## 1. The 36 datasets

32 from new data, 4 computed (*C*). Ids are proposals. TEMPO matrices: `http://statistici.insse.ro:8077/tempo-ins/matrix/<code>`. Eurostat codes:
`https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/<code>`.

### 1.1 Economy (10)

| Id | Source | Level, years | Licence | Links to | Limits and traps | Checked |
|---|---|---|---|---|---|---|
| `ro-net-earnings-county` *built* | TEMPO FOM106E, FOM106H | 42 counties, 2008–2025 | INS | employees, firms, pensions, poverty | Sections break in 2024 (CAEN Rev.2 → 3), the total does not; county of work, not of residence; army and interior left out; nominal lei | 1 |
| `ro-labour-productivity-nuts3` *built* | Eurostat `nama_10r_3nlp` | 42, 2000–2024 | Eurostat | GDP, GVA, earnings | Nominal; follows GDP by place of work | 2 |
| `ro-foreign-trade-county` *built* | TEMPO EXP101J, EXP102J | 42, monthly 2011–Sep 2026 | INS | turnover, GDP | Probably the firm's seat (Bucharest: 37.7 % of imports); "unspecified" up to 4.7 %; needs a yearly sum; 2026 incomplete | 1 |
| `ro-research-county` *built* | TEMPO CDP104B (spending), CDP102E (staff) | county, options 1995–2025; 2018 and 2025 read | INS | `ro-rd-expenditure-nuts2` (regions only) | Some counties missing in some years; the unit changes in 2005 | 2 |
| `ro-census-2021-employment-by-activity` *built* | [Census table 5.30](https://www.recensamantromania.ro/wp-content/uploads/2024/08/Tabel_5.30.xlsx) | 3,181 UATs (one by alias), 2021 | INS | activity, firms by CAEN, farm parcels | 5,560 of 60,420 cells hidden: group into farming / industry and construction / services, "at least"; the total equals `employed_population`, do not publish it twice | 1 |
| `ro-census-2021-commuting-county` *built* | [Census table 5.16](https://www.recensamantromania.ro/wp-content/uploads/2023/11/Tabel_5.16-1.xlsx) | 42, 2021 | INS | jobs per employed resident, vehicles, roads | Workers only, not pupils | 1 |
| `ro-car-registrations-county` *built* | TEMPO TRN102A | 42; new 2002–2025, used 2007–, electric 2020– | INS | vehicle stock, car age, GDP | Bucharest and Ilfov hold 54–68 % of new cars (leasing and company seats) | 1 |
| `ro-rural-development-projects` *built* | AFIR, [data.gov.ro](https://data.gov.ro/dataset/date-privind-proiectele-pndr) | 3,014 UATs, 2014–2020 programme, snapshot of July 2023; 2007–2013 too | CC BY 4.0 | EU projects, PNDL, Saligny, farm parcels | Only status "Contractat"; EUR (derived from the fixed grants, not written in the file); split by measure, not by beneficiary; no LEADER, no area payments. Never read names, titles, addresses | 1 |
| `ro-industrial-parks` *built* | MDLPA, [data.gov.ro](https://data.gov.ro/dataset/situatie-parcuri-industriale-octombrie-2024) | 117 parks: 78 UATs matched, 12 parks by hand; October 2024 | CC BY 4.0 | employees, firms, roads | Only 76 parks operate; better as points. Skip the contact columns | 1 |
| `ro-pension-to-earnings` *C* *built* | average pension ÷ net earnings | 42, 2008–2025 | INS | pensions, poverty | Pension by residence, earnings by workplace | – |

Built beside them: `ro-census-2021-commuting-shares` (*C*, the shares of the commuting table), an eleventh dataset, because a town's page shows its
county's value only from a dataset published by county alone. The target is therefore 305.

### 1.2 Politics (5)

All `civic` (ADR-0048, ADR-0096): no direction, no rank, no candidate named, never crossed with justice. Local elections by party and the Senate were
already open in the roadmap. `P` = `https://prezenta.roaep.ro/<election>/data/csv/sicpv/`.

| Id | Source | Level, years | Licence | Links to | Limits and traps | Checked |
|---|---|---|---|---|---|---|
| `ro-vote-local-council` *built* | 2024: `P` `pv_final_cnty_cl_<county>.csv` (`locale09062024v2`). 2020: [data.gov.ro](https://data.gov.ro/dataset/alegeri-pentru-autoritatile-administratiei-publice-locale-2020), station file 106 MB | 2024: all 3,186 codes (UATs + 6 sectors), votes **and seats**; 2020: votes | 2020 CC BY 4.0; 2024 none stated | mayor's party, turnout, local budgets | Seats = phase 1 + phase 2 columns; party columns differ per county; **independents' columns carry their names: sum them, never publish**. The 2020 UAT-level seats were not found (the open seats file is per county) | 2 |
| `ro-vote-county-council` *built* | 2024: `P` `pv_final_cnty_cj_<county>.csv` (Alba opened); 2020: the same station file (`Tip` = CJ) | per station → UAT | as above | votes for parliament, county council budgets | One row per station: add up as `AepTurnout.AddUp` does | 2 |
| `ro-vote-senate` *built* | 2024: `P` `pv_part_cntry_s.csv` (`parlamentare01122024`) | per station → UAT; header read | none stated | `ro-vote-parliamentary` (Chamber only) | 2012–2020 packages exist on data.gov.ro, Senate files *unverified* | 2 |
| `ro-associations-uat` *built* | Ministry of Justice, [data.gov.ro](https://data.gov.ro/dataset/registrul-national-ong-2026) | 3,070 UATs, July 2026 | CC BY 4.0 | turnout, firms per 1,000 | 90 % of rows match; misses gather (Vâlcea 50 %, Gorj 35 %): aliases first. Registered is not active. Never by purpose, ethnicity or religion | 1 |
| `ro-mayor-council-majority` *C* *built* | mayor's party × council seats | UAT, 2024 | as above | mayor continuity, budgets | Alliances: use `AepCompetitors`. Never laid over integrity data | – |

Found while building (ADR-0131): the councils of 2012 and 2016 have votes and seats in AEP's open packages, and the seats of 2020 per UAT are on
`https://prezenta.roaep.ro/locale27092020/data/csv/sicpv/pv_final_cnty_cl_<county>.csv`, so all four elections are published. The Senate of 2012-2020 is in the
Chamber's packages. The matching reached 96.4 % of the associations. Built beside them: `ro-associations-per-1000` (*C*), a companion the plan did not count.

### 1.3 Energy (8)

| Id | Source | Level, years | Licence | Links to | Limits and traps | Checked |
|---|---|---|---|---|---|---|
| `ro-large-combustion-plants` *built* | ANPM, data.gov.ro "Instalatii si emisii LCP_Directiva IED" [2025](https://data.gov.ro/dataset/bdf1ae43-3d53-4ab2-b4e1-bc2efeb8970a), [2024](https://data.gov.ro/dataset/169391fb-224a-4891-a231-e10540e700b1) | 85 plants (44 burned fuel in 2025): MWth, TJ by fuel, SO2, NOx, dust | CC BY 4.0 | heat distributed, air quality, GVA | Place only in the address text; several units per site; older years have other layouts (OGL-ROU-1.0) | 2 |
| `ro-ets-emissions` *built* | ANPM, [data.gov.ro](https://data.gov.ro/dataset/47b5239f-d888-4b6f-a369-5b469c04a212) | 131 sites in 2025, 2007–2025 | CC BY 4.0 | plants above, GVA, employees | **No place column.** Match by name to the [IED list](https://data.gov.ro/dataset/a2c377da-efee-4c45-8f21-912e38191a2f) (1,160 sites with locality and county). A loose test found 99 of 131 sites, 96 % of 2025 emissions; an upper bound, each match needs a look. If it fails: crops | 2 |
| `ro-heating-need-nuts3` *built* | Eurostat `nrg_chddr2_a` | 42, 1980–2025 (2015–2025 read) | Eurostat | gas and heat supplied, RO-ADAPT heating days | Heating and cooling degree days; another base than RO-ADAPT, do not join the series | 2 |
| `ro-census-2021-heating-county` *built* | [Census table 8.23](https://www.recensamantromania.ro/wp-content/uploads/2026/02/RPL2021_Tabel-8.23.xlsx) | 42, 2021 | INS | gas network, heat, air quality | Several answers allowed (sum 109 %): no pie. Empty dwellings included | 1 |
| `ro-saligny-gas-allocations` *built* | MDLPA, [data.gov.ro](https://data.gov.ro/dataset/pni-anghel-saligny-lista-obiectivelor-finantate-distributie-gaze-naturale) | 807 objectives, 42 counties; list of 2024 | CC BY 4.0 | `ro-natural-gas-uat` | Probably part of `ro-saligny-allocations`: never add. Objectives of associations fit no single UAT | 2 |
| `ro-ev-recharging-points-nuts3` *built* | Eurostat `road_if_rchtot` | 42, 2023–2025 | Eurostat | electric cars, PNRR chargers, OSM stations | Points, not stations; "under development" | 1 |
| `ro-prosumers-county` *not possible* | ANRE monthly PDFs, [index](https://anre.ro/consumatori/energie-electrica/cum-devin-prosumator/) | 42, June 2023–June 2026 | reserved | dwellings, income, electric cars | Layout changes; July 2024 is a scan, December 2024 is missing | 1 |
| `ro-prosumers-per-1000-dwellings` *C* *not possible* | prosumers ÷ dwelling stock | 42 | as above | – | Includes firms unless only persons are counted | – |

Found while building (ADR-0132): ANRE answers 403 to every automated request, so the two prosumer datasets are not built and the block is not worked around. The CO2 sites
are placed by the European Commission's Union Registry (all 295, by number), not by name. The gas projects are **not** part of `ro-saligny-allocations`. The plant files of 2014-2022
repeat one year's values and are unusable. Built beside them: `ro-census-2021-heating-shares` and `ro-ets-emissions-per-inhabitant` (*C*), and two ratios in existing datasets
(gas money per inhabitant, electric cars per charging point).

ANRE's installed power per plant is only a Power BI view (https://anre.ro/puteri-instalate/): no file. The JRC open power plant database (CC BY 4.0) is
of 2019: too old.

### 1.4 The rest (13)

| Id | Source | Level, years | Licence | Links to | Limits and traps | Checked |
|---|---|---|---|---|---|---|
| `ro-lau-degurba` *built* | [Eurostat LAU 2025](https://ec.europa.eu/eurostat/web/nuts/local-administrative-units) (XLSX, 19.9 MB) | 3,181 | Eurostat | every UAT dataset, as a group | 36 cities, 437 towns, 2,708 rural; not the legal rank (92 legal towns are "rural") | 1 |
| `ro-functional-urban-areas` *built* | same file, FUA and city columns | 1,400 in 32 areas | Eurostat | population, permits, migration, transit | Redrawn since 2021 (192 UATs then): no trend. 67 municipalities are in none: "no area", not "no data" | 1 |
| `ro-census-2021-villages-uat` *built* | [Census table 1.22](https://www.recensamantromania.ro/wp-content/uploads/2023/05/Tabel-1.22.xlsx) | 3,181, 2021 | INS | pipes, schools, doctors per inhabitant | "Villages with residents listed"; 59 UATs have hidden cells | 1 |
| `ro-mountain-area` *not possible* | [Order 97/1332/2019](https://legislatie.just.ro/Public/DetaliiDocumentAfis/211979) | 947 | none stated (official act) | farming, tourism, budgets | Two classes, never one flag: 658 EU, 290 national only | 1 |
| `ro-water-sewer-people-county` *built* | TEMPO PMI109A, PMI109B | 42; sewer 2006–, water 2008–, treatment 2011–2025 | INS | network km, water supplied, plants | Operators' figures | 1 |
| `ro-water-sewer-people-share` *C* *built* | the above ÷ residents | 42 | INS | – | Over 100 % in up to 5 counties (Bucharest, Tulcea, Brașov, Cluj…): withhold and report | – |
| `ro-wastewater-investment-need` *built* | ANAR, [data.gov.ro](https://data.gov.ro/dataset/raportare-directiva-91-271-ec), Article 17 file | 1,150 UATs, 2022 | CC BY 4.0 | sewer km, Saligny, EU projects | Million EUR; without treatment plants; leave out the 55 compliant ones (472 M); 281 dates are before 2025 | 1 |
| `ro-pug-status` *built* | [MDLPA register](https://datelocale.mdlpa.ro/ro/planning/registru-pug/) | 3,181, now | CC BY 4.0 | permits, new homes, flood zones | In force 586, needs update 1,416, unknown 1,177, annulled 2; unknown is grey, never "no plan"; leave out the 66 PUZ rows | 1 |
| `ro-school-classes-uat` *built* | Ministry of Education, [data.gov.ro](https://data.gov.ro/dataset/5c5a2c88-57fb-42c8-8d3a-a2d8666d6a55) + school network | 3,171, 2025–2026 (older years not opened) | CC BY 4.0 | exams, pupils, school buildings | A mixed class is a fraction: add fractions, never count rows; 213 duplicate rows | 1 |
| `ro-school-dropout-county` *built* | TEMPO SCL113A | 42, 2010–2024 | INS | exams, early leavers | Primary and lower secondary only; missing is not zero | 1 |
| `ro-life-expectancy-county` *built* | TEMPO POP217A | 42, 1990–2025 | INS | causes of death, doctors | §3 Vâlcea first; not comparable with Eurostat's regions | 1 |
| `ro-population-projections-nuts3` *built* | Eurostat `proj_25rp5` | 42, 2025–2100, 6 variants | Eurostat | ageing, pupils, climate projections | A projection, not a forecast: name the variant | 1 |
| `ro-family-doctor-deficit-uat` *held back* | [CNAS list, 30.06.2026](https://cnas.ro/wp-content/uploads/2026/09/Anexa_11_Localitati_fara_medic_de_familie.pdf) (PDF) | 1,043 | none stated | family doctors, distance to care | About 80 entries are villages, not communes: no UAT flag there | 1 |

Found while building (ADR-0133): the order on mountain areas is on a site that refuses AI agents, and both ministries answer 403. CNAS's terms are not "none stated": use with the source
named, not commercial, and its `robots.txt` refuses named AI crawlers; the finished dataset waits for the owner's decision. Its list has 43 and 45 villages, not about 80. The class lists
exist since 2015-2016, so eleven school years are published.

## 2. Next in line and extensions

- **Built, except LEADER groups (the sites answer 403) and children with parents abroad (no open source):** crops (TEMPO AGR108A/109A) and livestock (AGR201A), both from 2004; tourist bed-days in use (TUR103D, break 2021);
  disability benefits (ASS117B; never add the categories); state rental homes (ANL, OGL-ROU-1.0, about 330 UATs);
  [licensed social services](https://mmuncii.gov.ro/acreditare-furnizori-si-servicii-sociale/) (1,227 UATs; capacity only for residential types; reserved);
  LEADER groups (MADR PDF, 3,019 UATs in 246 groups; never read the contacts); children in care or with parents abroad (ANPDCA, reserved).
- **Reserve:** household size (`cens_21hhcs_r3`), dwelling amenities (census 8.22), accounts of non-profit entities, work accidents (ACC102B),
  floods and landslides listed by Law 575/2001, driving time to a primary school (needs a Parquet reader; flag 114 UATs), public hospital finances
  2019–2023 (December files only: the "consolidated" 2023 file adds 12 cumulative months), listed monuments (PDFs per county).
- **Extended (built):** killed and injured on roads (TRN105B; injured from 2005); minimum income 2011–2025 (ASS118F; another benefit from 2024);
  business demography 2021–2024 (`bd_size_r` and its family, a separate series); registered unemployed as a share of the population aged 18–62 (SOM101F,
  monthly per UAT; the population is by domicile; INS says it is **not** an unemployment rate).

## 3. Problems found in data already published or close to it

- **Vâlcea, deaths (flagged since 2026-12-26, ADR-0130).** Eurostat `demo_r_gind3`: 4,695 deaths in 2010, 3,280 in 2024 (−30 %; Romania −6 %; Sibiu, Argeș, Dolj, Olt and
  Arad −5 % to −14 %). Crude rate 9.6 per 1,000 against 12.8. Probably registration, **cause not proven**. Death counts and rates there need a note, and
  life expectancy (highest in the country) must not top a rank. In 2025 INS counts 4,661 deaths, back at the usual share of the country.
- **Brăila 2025, INS.** Family benefit (ASS118D) and minimum income (ASS118F) look swapped, judged by the average payment. Withhold and report both.

## 4. Looked at and dropped

| Candidate | Why |
|---|---|
| Driving time to a hospital (GISCO) | 155 of the 290 UATs with hospital beds have no hospital point (Deva, Alba Iulia, Tulcea) |
| MDLPA cooperation list, February 2023 | The metropolitan column looks like places that may associate, not members |
| IGSU drought classes | 2016–2017, undefined index, contradicts the climate data |
| Employment rate per county (TEMPO FOM116A) | Jobs by workplace over residents: Giurgiu 37.5 %, Bucharest 93.1 % |
| Temporary migration per county (POP320C, POP321C) | A national figure split by a fixed key |
| Fertiliser (AGR104A) | False zeros, copied years |
| Road freight (Eurostat) | Sample noise: 22 % of yearly changes exceed 30 % |
| Chronic patients (CNAS) | 24 % have no county |
| Property sales (ANCPI) | Only 2017 is a complete year |
| EU projects 2021–2027 | Usable lists for 2 of 8 regions |
| Public debt per UAT; staff posts per UAT | No file; posts stop in 2017 |
| Water operators and the places they serve (ANRSC licences) | The November 2026 file was read: operator and licence only, no places served |
| Traffic census 2022 (CESTRIN) | 403, not bypassed |

**Not checked:** EEA (deaths linked to PM2.5 per county, industrial register) and JRC (ARDECO) were down on 2026-12-26; JRC says until 4 January 2027.
EEA's PM2.5 figures are the strongest open lead.
