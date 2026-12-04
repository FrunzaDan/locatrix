# Research: spending programmes, politics and integrity per place, 2026-12-04

Area `spending-politics`. Everything was checked on 2026-12-04 with curl, the data.gov.ro CKAN API
(`package_search`/`package_show`, no key), the INS TEMPO API and WebFetch/WebSearch. Samples are in
`(session scratchpad, not kept)/spending-politics/` (all ≤ 6 MB; an 81 MB ANI PDF was read and
deleted at once). Not repeated here: SEAP procurement, the MF CUI bridge, MIPE EU project lists (public-money.md); turnout
files and the `plati-anghel-saligny` sheet layout (discovery.md); AEP 2009–2020 packages (inventory.md).

**Hard rules used throughout.** Aggregates per place only. No named person, case or accusation is listed here or should
be published. Every relation below is a question for the reader, never a finding of wrongdoing. "An allocation is not
wrongdoing; an indictment is not a conviction."

## Key findings
1. **Programme money per UAT is open (CC BY 4.0) but by name, not SIRUTA.** MDLPA publishes Anghel Saligny allocations
   (one list, 4,541 projects, 49.9 bn lei for 2022–2028) and *every payment* of Saligny, PNDL and PNRR (MDLPA components)
   as daily/monthly XLS/XLSX. PNDL I/II allocation lists (2015–2020) are OGL-ROU-1.0. Package slugs are often junk
   (`gh`, `ff`, `yukk`, `sasa`), so discovery must use organisation + title, not slugs.
2. **Mayor's party per UAT can be derived for 2012, 2020 and 2024 with stated licences or open files**: 2020 (CC BY 4.0,
   SIRUTA per polling station), 2024 (prezenta.roaep.ro per-county CSVs with `uat_siruta`; no licence text found),
   2012 (OGL, per polling station, circumscription name, no SIRUTA). **2008 and 2016 were not found** as files.
   Result files carry candidate names in the column headers: the pipeline must keep the party only.
3. **The government reserve fund has no per-UAT dataset.** Only a 2014–2016 per-decision list (HG level). Per-UAT money
   from it reaches budgets as "Sume defalcate din TVA pentru echilibrare" — already built as `vat_equalisation`
   (mixed with formula equalisation, so it is a proxy, not "reserve fund").
4. **Integrity data is national or regional, PDF, all rights reserved.** DNA (per territorial service, prose in a
   261-page PDF), ANI (national counts by function; a county map image), PICCJ (PDF, no county annex), MJ court
   statistics (national by court tier, CC BY 4.0), TEMPO corruption convictions (national only). County-level crime
   exists in TEMPO (JUS107B, JUS104C, JUS109A). Nothing per UAT — and per UAT it must not exist (one mayor per UAT).
5. **Alignment is often near-universal or empty**: grand coalitions (PSD+PNL+UDMR, Nov 2021–2025) cover most mayors;
   the technocratic cabinet (Nov 2015–Jan 2017) aligns with none. Any "aligned vs not" view needs the cabinet table by date.

## 1. Spending per UAT
| # | Source, URL | Link | Publisher | Data, format | Level, ids | Years, cadence | Licence (CKAN `license_title`, `package_show`) | Personal data | Group | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| S1 | Saligny allocations `https://data.gov.ro/dataset/lista-completa-obiective-investitii-finantate-programul-national-de-investitii-anghel-saligny` | 200 | MDLPA (`mdrap`) | XLSX 584 KB, one sheet per county (42): `Nr. crt., ID (project), Tip U.A.T., U.A.T., Denumire obiectiv, Sume alocate de la bugetul de stat 2022-2028`. 4,541 rows, 3,064 (county, name) pairs, 49.89 bn lei (my sum); includes county councils (~148 rows), ADIs and partnerships (9 rows: not one UAT) | UAT name + type + county sheet; **no SIRUTA** (ID is the project id) | snapshot 2026-08-06; earlier lists 2022-04 (requests), 2022-07, 2022-09 | "Creative Commons Attribution 4.0" | no (project titles only) | A | **use** |
| S2 | Saligny payments, e.g. `https://data.gov.ro/dataset/plati-programul-national-de-investitii-anghel-saligny-pnias-2026-prezent` (+ ~45 monthly packages 2022-12 → 2026) | 200 | MDLPA | XLSX per payment date; sheets `INFRASTRUCTURĂ`, `GAZE`: Județ, UAT, objective, category, contract no./date, total value, state-budget value, amount requested, partial payments, **designer and builder firm names** | UAT name + county | 2022-12 → 2026-11-17; several files a month | "Creative Commons Attribution 4.0" | firm names (some may be sole traders): aggregate only | A (paid per UAT/year) | **use** |
| S3 | PNDL I and II allocations `https://data.gov.ro/dataset/lista-obiective-de-investitii-si-sume-alocate-prin-pndl-i-2015-2019-la-01-10-2018`, `…pndl-ii-2017-2020-la-01-10-2018`; older `https://data.gov.ro/dataset/pndl` (2014–2016 stages) | 200 | MDLPA (ex-MDRAP) | XLS 3.5 / 5.6 MB, one sheet per county (`AB`…): `Denumirea UAT, Denumirea obiectivului, Alocații de la bugetul de stat` | UAT name + county; no SIRUTA | PNDL I 2015–2019, PNDL II 2017–2020, state at 01.10.2018 (one-off) | "Open Government Licence Romania 1.0" (`uk-ogl`) | no | A | **use** (allocation snapshot 2018) |
| S4 | PNDL payments `plati-pndl-*` (~55 packages), latest `https://data.gov.ro/dataset/plati-programul-national-de-dezvoltare-locala-pndl-2026-prezent` | 200 | MDLPA | XLSX per payment date: `Nr. crt., Beneficiar ("CL <name>"), Suma, Explicaţii (county in text, filled down), Data` | beneficiary name; county from the "Explicații" line | 2019-11 → 2026-11 | `uk-ogl` to mid-2020, then "Creative Commons Attribution 4.0" | no | A | **use** (paid per UAT/year) |
| S5 | PNRR payments (MDLPA components) `https://data.gov.ro/dataset/plati-planul-national-de-redresare-si-rezilienta-pnrr-2026-prezent` (+ ~45 packages 2022-08 →) | 200 | MDLPA | XLS per date: `Beneficiar, Suma, Explicaţii, Componenta (C10, C5…), Data`. Quirk: the XLS also carries stale hidden sheets "ANGAJAMENTE BUGETARE 2014" (PNDL commitments) — read only the dated sheet | beneficiary name | 2022-08 → 2026-11-27 | "Creative Commons Attribution 4.0" | no | A | **use** (only MDLPA's PNRR share; other ministries' PNRR projects: no list found) |
| S6 | Reserve fund 2014–2016 `https://data.gov.ro/dataset/analize-privind-fondul-de-rezerva-al-guvernului` | 200 | Min. Consultare Publică | XLS: per HG: date, HG no., beneficiary institution, purpose, amount, budget line, category ("Bugete ale UAT-urilor" = lump sums, UAT lists only in the HG annex) | HG level, not UAT | 2014–2016, one-off (2016-11-21) | `uk-ogl` | no | E | no: not per UAT; HG annexes (Monitorul Oficial) would need text parsing, not verified |
| S7 | Already built: `ro-local-budget-uat-revenue/vat_equalisation`, `state_subsidies`, `income_tax_equalisation`, `county_fund` (2024), `ro-local-budget-transfers-per-capita/*` | built | MDLPA | lines that carry discretionary money (reserve fund → TVA echilibrare; CJ fund → 04.02.05) | SIRUTA | 2006–2014, 2024 | built (CC BY / OGL) | no | A | **use** as transfer proxies |
| S8 | Procurement and EU funds per UAT | see public-money.md | | | | | | | | |

## 2. Politics per UAT
| # | Source, URL | Link | Data | Level, ids | Years | Licence | Personal data | Group | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| P1 | AEP locals 2020 `https://data.gov.ro/dataset/alegeri-pentru-autoritatile-administratiei-publice-locale-2020` | 200 | `pv_final_cntry_p.csv` (per county: votes and **mandates per party** for mayor), `…_pcj.csv` (county president), `…_cj.csv`, `…_cl.csv`; polling-station file 106.6 MB with `uat_siruta`, `Competitor`, `VVE` (from `legenda.txt`); round-2 re-runs | county files; UAT via polling stations + SIRUTA | 27.09.2020 (+11.10.2020 re-runs) | "Creative Commons Attribution 4.0" | candidate names in rows/headers: drop | A | **use**: mayor's party per UAT = party of the top VVE for type P |
| P2 | AEP locals 2024 `https://prezenta.roaep.ro/locale09062024v2/data/csv/sicpv/pv_final_cnty_p_<county>.csv` (e.g. `_ab`, 62 KB) | 200 | one row per UAT: `uat_name, uat_siruta`, a…f, then `"<CANDIDATE>-<PARTY>-voturi"` columns (Alba: 78 UATs = all) | **UAT with SIRUTA** | 09.06.2024 + partial locals 2025 (`elections.json` lists by-elections) | **no licence or terms text found** (also discovery.md) | candidate names in headers: drop | A | **use after licence decision** |
| P3 | AEP locals 2012 `https://data.gov.ro/dataset/alegeri-pentru-autoritatile-administratiei-publice-locale-2012` | 200 (http→https 301) | 8 regional CSVs (13–43 MB, UTF-16), structure file: `TUR, JUD, CIRC, DEN_CIRC, SV, TIPPV (1 P, 2 CL, 3 CJ, 0 PG/PCJ), …, CODU (party code), VVE, MAN_*` | polling station → circumscription **name**; no SIRUTA | 10.06.2012 | "Open Government Licence Romania 1.0" | names: drop | A | **use** (name match) |
| P4 | Locals 2008, 2016 | not found on data.gov.ro (AEP has 24 packages; none for these) nor on roaep.ro (Google Sites; `alegeri.roaep.ro` redirects to a presentation page) | — | — | — | not verified | — | — | **gap**: EFOR's map uses them (source not stated) |
| P5 | Parliament/presidential per UAT 2009–2020 (data.gov.ro AEP), 2024–2025 (prezenta.roaep.ro) | 200 | see inventory.md 4.1 / discovery.md; the 2024–2025 result file names I guessed returned 302 | polling station → `UAT_SIRUTA` | 2009–2025 | OGL / CC BY; prezenta: none found | — | A | use 2009–2020; 2024–2025 maybe |
| P6 | Government by date (public record) `https://en.wikipedia.org/wiki/List_of_prime_ministers_of_Romania` (cross-check with gov.ro / Monitorul Oficial investiture decisions, not done) | 200 | cabinets and parties: Boc I/II, Ungureanu, Ponta I–IV, Cioloș (technocratic, 17.11.2015–04.01.2017), Grindeanu, Tudose, Dăncilă (PSD–ALDE), Orban (PNL), Cîțu (PNL–USR PLUS–UDMR), Ciucă (PSD–PNL–UDMR), Ciolacu I/II, Bolojan (to 20.10.2026), then a new cabinet (page says PSD; not cross-checked) | national | 2008–2026 | text CC BY-SA; facts | public officials | E (a small dated table in the repo) | **use** (cite the official decisions) |

## 3. Integrity and crime (aggregates only)
| # | Source, URL | Link | Data | Level | Years | Licence / terms (quote, URL) | Personal data | Group | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| I1 | INS TEMPO `JUS107B` crime rate /100k; `JUS104C` persons convicted; `JUS109A` offences solved (`http://statistici.insse.ro:8077/tempo-ins/matrix/JUS107B`) | 200 | counts and rates | **county** (56 rows: total, macro-regions, regions, 42 counties) | 1990–2025 (updated 2026-10) | INS TEMPO, already used by Locatrix | no | A | **use** |
| I2 | TEMPO `TSZ1682` convictions for corruption and service offences (bribe given/taken, influence peddling); `TSM1653` fraud, money laundering, tax evasion | 200 | counts | **national only** | 2008–2025 | INS | no | A (country) | maybe: national line only |
| I3 | MJ court statistics `https://data.gov.ro/dataset/rapoarte-statistice-01-01-2023-31-12-2023` (`01.coruptie_evaziune_discriminare_conflict_2013-31.12.2023.xlsx`, `06.cauze_abuz-in-serviciu_2000-…`) | 200 | cases and convicted persons by offence and **court tier** (judecătorie/tribunal/curte de apel) | national by tier, **no county** | 2000/2013–2023 | "Creative Commons Attribution 4.0" | no | A (country) | maybe (national context) |
| I4 | DNA annual report `https://www.dna.ro/obiect2.jsp?id=745` (2025, PDF 3.9 MB, 261 pp.); list `https://www.dna.ro/results.xhtml` | 200 (pna.ro: no answer) | §6.6 per **territorial service** (Alba Iulia, Bacău, Brașov, Cluj, Constanța, Craiova, Galați, Iași, Oradea, Pitești, Suceava, Timișoara + central): cases to solve, solved, indictments, plea agreements, defendants — in prose; national defendant categories as counts (e.g. "11 primari") | territorial service ≈ court-of-appeal area (several counties) | reports 2024–2026 listed (archive selector 2003–2026) | "2005-2026 Direcția Națională Anticorupție - Toate drepturile rezervate" (results.xhtml footer) | prose also names people and cases: never copy text | A (service area) | maybe: hand-extracted counts only; owner/legal decision |
| I5 | PICCJ reports `https://www.mpublic.ro/index.php/ro/activitate/raport-de-activitate` | 200 | yearly PDF reports 2011–2025; only 2021 has a statistics file (`.pps`) | national; county breakdown not found | 2011–2025 | "© 2026 PICCJ." | — | E | no |
| I6 | ANI reports `https://integritate.eu/resurse/rapoarte/` (2025 PDF, 81 MB; 2024 annexes PDF) | 200 | counts of solved files by function (mayor, councillor…), PREVENT procurement warnings (230 in 2017–2025; 2025 by buyer type: 5 municipalities, 1 town, 3 communes, 4 county councils); "Maparea incidentelor" = a county map **image** | national; county only as a picture | 2008–2025 | terms page `https://integritate.eu/conditii-de-utilizare-2/` has no reuse clause ("Utilizatorii vor folosi informaţiile … pe propria răspundere") | reports name people: never copy | E | no (no data file) |
| I7 | Curtea de Conturi: national report + per-county "Raport privind finanțele publice locale" (prejudicii, abateri) | `www.curteadeconturi.ro` → **403** to curl and WebFetch | per county (press reports, e.g. alba24.ro, Oct 2026) | county (UAT findings are per named institution) | yearly | not verified | per-UAT reports point to identifiable officials | A (county) | maybe: owner to check in a browser |
| I8 | ONPCSB `https://onpcsb.ro/ro/a/228/statistici` | 200 | one "Statistici … Legea 129/2019" page (2024) | national (not seen otherwise) | 2024 | "Copyright © 2026 O.N.P.C.S.B." | — | E | no |
| I9 | CSM `https://www.csm1909.ro/Pages/267/Rapoarte-şi-date-statistice` | home 200, this page **403** | reports on the state of justice | per court (not verified) | — | not verified | — | — | not verified |
| I10 | OpenTender Romania (red flags per buyer) `https://data.open-contracting.org/en/publication/75` | 200 | SEAP-derived OCDS, JSON/XLSX/CSV | per buyer | 2007–2024 | "Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)" | — | A | no: NC/SA; compute the same flags from SEAP (CC BY) instead |

## 4. Prior work (method and data; Locatrix shows data and asks, never asserts)
| Work, URL | Method, data | What it reports (aggregates) |
|---|---|---|
| Expert Forum, "Harta clientelismului" 2004–2022 `https://expertforum.ro/harta-clientelism` (v. March 2022); PNDL 2015–2020 map `https://expertforum.ro/apps/pndl/` (April 2021) | sums of Reserve Fund, PNDL and older MDRAP programmes per locality, joined to the mayor's party "in the selected year" (locals 2008, 2012, 2016, 2020); per-capita view; Tableau; **no data download, no licence** ("© Expert Forum (EFOR) 2011 ·· 2026") | an index linking allocations to the mayor's party; shares by party per period |
| EFOR Policy Brief 45, "Clientelismul politic 2012–2016" `http://expertforum.ro/wp-content/uploads/2016/03/PB-45-Clientelism-2012-2016.pdf` | Reserve Fund HGs + PNDL lists; party switches after OUG 55/2014 handled by fixing **October 2014** as the reference ("552 de primari … să schimbe partidul") | party shares of Reserve Fund and PNDL money (PSD ~58 % of the Reserve Fund in the period, per the brief) |
| EFOR "Clientelism fără rezerve" `https://expertforum.ro/clientelism-fara-rezerve` (Oct 2021) | 224 HGs 2008–2021, central institutions excluded | party shares of one 2021 HG; communes got nearly half of Reserve Fund money 2008–2021 |
| EFOR on Saligny (press: digi24.ro, europalibera.org 2022, g4media.ro) | MDLPA lists × locals 2020 | projects and value by mayor's party; approval rate by party; PSD/PNL got "ceva mai mult decât aveau primari … sub 10 la sută" (Europa Liberă quoting EFOR) |
| Puscas (2021), "When does the winner take more?", Warwick-Monash WM-ESP 2021-05 `https://warwick.ac.uk/fac/soc/economics/research/wmesp/manage/5_-_georgiana_puscas.pdf` | sharp regression discontinuity on close mayoral races; 318 municipalities/towns, 2012–2018 excl. 2016 ("lack of alignment in 2016"); self-built fiscal data | aligned: ~19 % more equalisation, 46 % more subventions, 30 % more road transfers per capita; decentralised-cost transfers non-discretionary |
| Borcan (2016), "The Illicit Benefits of Local Party Alignment in National Elections", UEA-ECO-16-10 `https://ueaeco.github.io/working-papers/papers/ueaeco/UEA-ECO-16-10.pdf` | RDD, 2012 locals × 2012 impeachment referendum, electoral forensics | higher turnout in aligned localities; abnormal vote-count distributions |
| Gherghina & Volintiru (2023), "Budgetary Clientelism and Decentralization in Hungary and Romania", J. of Developing Societies 39(1) `https://eprints.gla.ac.uk/288001/1/288001.pdf` | original dataset of 2019 central-to-local transfers × party of local government | decentralisation and electoral system explain discretionary transfers |
| Funky Citizens, municipal budget transparency 2024 `https://funky.ong/wp-content/uploads/2024/04/Transparenta-bugetelor-de-municipii-2024-Funky-Citizens.pdf` | 103 municipalities + 6 sectors scored on legal calendar, public debate, open format (4th year) | a per-municipality transparency score (licence not stated: not reusable without permission) |
| Not opened: Dincă et al., electoral cycle and municipal spending (`https://www.ceeol.com/search/article-detail?id=532813`); Mutascu (2008, MPRA) | — | — |

## 5. Correlation views (questions, with ids; "(cand.)" = candidate source, not built)
Alignment flag `aligned(uat, date)` = mayor's party (last locals or by-election before the date) ∈ parties of the cabinet on
that date (P6). Colours: party is a category with no better/worse → neutral categorical palette, never red.
| # | Question shown to the reader | X | Y | Level | Years that overlap | Note |
|---|---|---|---|---|---|---|
| Q1 | How is Saligny money per inhabitant spread across mayors' parties, next to needs? | S1 lei ÷ `ro-population-uat/population_domicile` 2022 (cand.) | mayor's party 2020 (P1); needs: `ro-water-sewer-network-ratios/sewer_network_km_per_1000`, `ro-urban-streets-ratios/streets_modernised_share` | lau | allocation 2022; locals 2020 | approval by a PSD–PNL–UDMR cabinet → alignment ≈ universal; compare parties, not aligned/not |
| Q2 | Same for PNDL I/II | S3 ÷ population 2015/2017 | party 2012 (P3); aligned with Ponta IV (2015) / Grindeanu–Dăncilă (2017–2018) | lau | 2015–2020 vs 2012 (2016 locals missing) | flag: party switches 2014 (OUG 55) |
| Q3 | Do equalisation amounts per inhabitant differ by alignment? (Puscas, descriptive only) | `ro-local-budget-uat-revenue/vat_equalisation`, `income_tax_equalisation` ÷ pop | aligned flag | lau | 2008–2014 (locals 2008* / 2012), 2024 (locals 2020/2024) | *2008 party not available; reserve fund is inside "TVA echilibrare" |
| Q4 | Subsidies per inhabitant vs alignment | `ro-local-budget-transfers-per-capita/subsidies_per_capita` | aligned flag | lau | 2012–2014, 2024 | |
| Q5 | County council money: does the county fund reach UATs of the council president's party more? | `county_fund` (2024) and `income_tax_equalisation` ÷ pop | mayor party = PCJ party (P1 `_pcj`, P2) | lau within county | 2024 vs locals 2020/2024 | PCJ elected directly in 2008, 2012, 2020, 2024; by councils in 2016 |
| Q6 | Does capital spending rise in election years? | `ro-local-budget-spending-shares/capital_expenditure_share` 2012 (and 2008, 2004) | same UAT, 2011/2013 (2007/2009) | lau | 1999–2014 only | an election-year bump also follows EU cycles: show the 2010–2011 non-election change beside it |
| Q7 | Is paid money catching up with allocated money, by party? | S2 paid to date ÷ S1 allocated | party 2020/2024 | lau / county | 2022–2026 | implementation speed; capacity confound |
| Q8 | Is procurement concentrated? | SEAP top-supplier share and HHI of contract value per UAT (public-money #1, #3) (cand.) | `ro-local-budget-per-capita/expenditure_per_capita` 2024; county: I7 findings (cand.) | lau; county for audits | 2022–2026; 2024 | concentration is a *risk flag*, normal in small UATs (one road firm) |
| Q9 | Share of direct awards / negotiated procedures | SEAP "Tip procedura" counts per UAT (cand.) | population band | lau | 2022–2026 | |
| Q10 | Does money follow turnout? (Borcan direction) | S1/S3 per inhabitant | turnout locals 2020 (discovery.md) | lau | 2020 → 2022 | reverse causality possible |
| Q11 | Competitive vs discretionary: does a party gap appear in Saligny but not in competitive EU POR? | MIPE POR paid per inhabitant (public-money #10) vs S1 per inhabitant | party 2020 | lau | 2014–2020 programme to 2025; 2022 | a "placebo" contrast, still a question |
| Q12 | Crime rate per county vs local budget per inhabitant | `JUS107B` (cand.) | `ro-local-budget-per-capita/expenditure_per_capita` (county) | nuts3 | 1999–2014, 2024 | counts reflect reporting and policing |
| Q13 | Enforcement activity vs money (only with an owner/legal decision) | DNA defendants per 100k per territorial service (I4, hand-extracted) | EU + Saligny lei per inhabitant, same counties | service area | 2024–2025 | prosecutors' activity measures enforcement, not corruption; no ranking |
Derived (no new source): discretionary share = (`state_subsidies` + `vat_equalisation` + `county_fund`) ÷ `revenue`;
share of aligned mayors per county per year; allocation per inhabitant by population band (< 2k, 2–5k, 5–10k, > 10k).

## 6. Statistical pitfalls (to print beside every view)
- **Needs-based allocation:** rural communes with no sewer or paved roads should get more; PSD holds more rural mayoralties,
  UDMR is concentrated in Harghita/Covasna/Mureș — a party gap can be a geography or needs gap. Show the needs indicator.
- **Selection:** money goes only to UATs that applied with projects; applications track administrative capacity.
- **Population size:** per-capita values explode in small communes (a 20 M lei road in 1,000 people); use bands and medians,
  not means; flag small-number noise.
- **Timing:** request (2021–22) → allocation (2022) → contract → payment (2023–26); multi-year 2022–2028 totals; nominal lei.
- **Who is "aligned":** grand coalitions 2021–2025 and the technocratic cabinet 2015–2017 leave no contrast; coalitions change
  mid-year (dates, not years). Party switching (OUG 55/2014: 552 mayors), by-elections, independents and local alliances
  break the "party at election" link; reverse causality (mayors join the governing party to get money).
- **Ecological fallacy and multiple comparisons:** a county pattern says nothing about one UAT; many views → some patterns by
  chance. Never fit a line between a category (party) and money; show distributions (box/strip per party).
- **Integrity statistics measure institutions' activity** (staffing, priorities, territory of a service), not corruption.

## 7. Legal and ethical limits
- **No per-UAT integrity data, ever.** A UAT has one mayor, so a per-UAT count of cases, audit losses or ANI files is data
  about an identifiable person: GDPR art. 10 (offences and convictions only under official authority) and art. 9
  (political opinions) apply. Publish integrity counts only at county or territorial-service level, from official
  statistics, with small counts suppressed (e.g. < 5) — threshold is an owner decision.
- **Presumption of innocence** (Constitution art. 23(11)): never mix indictments and convictions; label "trimiși în
  judecată ≠ condamnați". **Defamation / dignity** (Civil Code art. 72 and civil liability): never combine a party map and an
  integrity layer on the same place, never rank places as "corrupt". (Legal points not checked by a lawyer.)
- **Party per UAT** is an official election result (made public by the candidate), but the 05-gods-eye decision says
  "turnout only, no party choropleth without an owner decision" — Q1–Q5, Q7, Q10, Q11 need that decision.
- Fixed labels: "Allocation is not wrongdoing." "A correlation is a question, not a finding." "Contract value ≠ payment."
  "Source: MDLPA lists by name, matched to SIRUTA by Locatrix; unmatched rows are in the build report."
- No text copied from DNA/ANI/PICCJ reports (all rights reserved, and they name people); numbers only, cited by page.

## Recommendations (top 3)
1. **Programme money per UAT (S1, S2, S4, S5; CC BY 4.0 / OGL).** First step: a one-off script (outside the repo) that reads
   `lista-completa-…-anghel-saligny.xlsx`, keeps rows of type comună/oraș/municipiu, matches (county sheet, normalised name,
   type) to SIRUTA and reports unmatched rows, county councils and ADIs separately; then sums the payment files by year.
2. **Mayor's party per UAT for 2020 and 2024 (P1 CC BY; P2 after the licence decision), 2012 by name (P3), plus the dated
   cabinet table (P6).** First step: owner decision (ADR) on showing party data at all; then aggregate
   `pv_final_cnty_p_<county>.csv` to (SIRUTA, winning party), dropping candidate names in the reader.
3. **County integrity context from TEMPO (I1: JUS107B, JUS104C, JUS109A)** — the only open, per-county, yearly series. First
   step: add the three matrices to `build-inputs` via the existing TEMPO builder; keep DNA/ANI/Curtea de Conturi out until
   an ADR on criminal-data aggregates and a browser check of curteadeconturi.ro.

## Not verified
- Files for locals 2008 and 2016; AEP result file names for parliamentary/presidential 2024–2025; any licence or terms on
  prezenta.roaep.ro / roaep.ro (none found); 2024 `_pcj` file.
- Per-UAT reserve-fund allocations 2017–2026 (only HG annexes; legislatie.just.ro not tried); PNRR project lists of other
  ministries per UAT.
- Curtea de Conturi site (403), CSM statistics page (403), ANI "Condiții legale" page, DNA reports before 2024 (archive
  selector), ONPCSB 2024 statistics page content.
- Name-to-SIRUTA match rates for S1–S5 and P3 (not run). Whether Saligny allocation dates per project exist (the full list has none).
- Cabinet after 20.10.2026 (Wikipedia only). Prior-work figures quoted via press were not checked against EFOR's PDFs except PB 45.
- Whether SEAP "Notificări de atribuire" carry the number of bids (needed for a single-bid share).
