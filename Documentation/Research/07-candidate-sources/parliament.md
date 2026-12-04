# Parliament data by county (checked 2026-12-04)

Method: curl and WebFetch of cdep.ro, senat.ro, data.gov.ro CKAN API, GitHub search. Samples in `.../research/parliament/`. Repo read-only; no forms, no keys.
Key finding: the Chamber of Deputies publishes the county (circumscription) lists per legislature as plain HTML (stable URLs, ISO-8859 era but now UTF-8), per-member activity counters, and a per-vote XML. The Senate is HTML/WebForms only. No open dataset (data.gov.ro) of MPs, bills or votes exists. Community projects are dead or stale.

## 1. Chamber of Deputies (cdep.ro) - primary publisher

Base: `https://www.cdep.ro/ords/pls/...` (200 on 2026-12-04). `https://www.cdep.ro/robots.txt` says only: "User-agent: * Disallow: /declaratii/" (asset declarations are excluded; everything below is allowed).

| Source | Link status | Data / format | Level, ids, years | Group | Verdict |
|---|---|---|---|---|---|
| Deputies per circumscription: `parlam/structura2015.ce?idl=1&cir=<1..43>` (`&leg=2020` etc.) | 200 for cir=13 current, `leg=2020`, `leg=2008` (verified Cluj in each) | HTML table: name, party "la alegeri" (at election), party "în prezent / la sfârşitul mandatului" (blank if unchanged, e.g. 2020 Cluj: Băltăreţu PLUS -> USR; 2008 Cluj: Giurgiu PDL -> PSD). 2008 list shows "colegiu uninominal" instead of order number. | 43 circumscriptions: 1..41 counties, 42 București, 43 Diaspora (listed on `structura2015.ce?idl=1`). Legislatures 2024, 2020, 2016, 2012, 2008 (links on page; 2016/2012 not individually fetched). No numeric id of member in the table; member link `structura2015.mp?idm=<n>&cam=2&leg=<year>` is in the HTML. | B/A (per county, per legislature) | use |
| Member page `structura2015.mp?idm=1&cam=2&leg=2024` | 200 | HTML. Verified fields: circumscription ("aleasa deputat în circumscriptia electorală nr.35 SUCEAVA"), validation date and decision, party, parliamentary group + role (e.g. "Vicelider - din feb. 2025"), committees, and "Activitatea parlamentară în cifre": "Luări de cuvânt: la 27 puncte de sumar (în 23 şedinţe) ... Propuneri legislative iniţiate: 67, din care 16 promulgate legi; Proiecte de hotarâre iniţiate: 1; Întrebari şi interpelări: 7; Moţiuni: 1". Also lists past mandates (2024-prezent, 2020-2024, 2004-2008) and constituency office addresses. Date of birth also shown (do not publish). | per member, per legislature | C: summarise per county | use (counts), scrape politely |
| Group changes | Shown on member page (current group + "la alegeri" vs "în prezent" on the county list) | HTML; no change history with dates found in the lists, only start dates of roles | - | C | maybe (dates of migration not verified) |
| Bills: `proiecte/upl_pck2015.lista?cam=2&anb=2025` (also `anl`, `anp`; years 2005..2026 on `upl_pck2015.home`) | 200; verified 30 rows for 2025 | HTML list: number (e.g. BP38/03.03.2025), title (full), stage ("la Senat", "raport depus"...), date. Initiators appear on the bill detail page (not fetched; Senate list shows initiators inline, see 2.). Titles allow keyword tagging ("comuna", "oraş", "judeţul"). | Bill, not member; link bill->member via detail page (not verified) | C | maybe (needs detail-page scrape per bill) |
| Roll-call votes: `steno/evot2015.data` (calendar), `steno/evot2015.Nominal?idv=<n>`, **XML** `steno/evot2015.xml?par1=2&par2=<idv>` | 200; XML 21.9 KB, content-type text/xml, verified | XML ROWSET/ROW with VOTID, NUME, PRENUME, GRUP, CAMERA, VOT (DA/NU/ABS/-) per member per vote. No county and no member id: join by name+group (name collisions possible, not verified). Vote page also gives subject, bill number, totals "Pentru (DA): 142" | per vote per member, current legislature at least (idv 37417 dated 2026); older legislatures not verified | C (attendance = share of non-"-" per member, per county) | use (best structured source) |
| Questions and interpellations `parlam/interpelari2015.home`; plenary speeches (stenograms `steno/steno2015.home`); committee docs | 200 (home pages) | HTML search forms; per-member counts already on member page | - | C | maybe (counts from member page suffice) |
| Sanctions `parlam/sanctiuni_parlam.lista_sanctionati?leg=2024&cam=2` | linked from home | HTML list | per member | - | no (disciplinary, skip; judgemental) |

Terms: Legal notice `https://www.cdep.ro/ords/pls/dic/site2015.page?id=794`: "reproducerea lor nu este autorizată decât în scopuri necomerciale, cu respectarea integrităţii elementelor reproduse şi menţionarea sursei" (text and multimedia). Also: "Baza de date legislativă ... nu are caracter oficial" and the printed Monitorul Oficial is authoritative. No open licence (not OGL, not CC). No API. Implication: non-commercial reuse with attribution and link back; facts/counts derived are lower risk than copying text; get the owner's decision. Photos are copyright-protected: do not copy. Personal data: names, party, office are official-record; birth dates, addresses of offices, CV: not needed.

## 2. Senate (senat.ro)

| Source | Link status | Data | Verdict |
|---|---|---|---|
| `https://www.senat.ro/FisaSenatori.aspx` (+ `?Judet=CJ`, `&LegislaturaID=<guid>`) | 200 (571 KB). Page lists circumscriptions nr.01..43 and legislatures 2020-2024, 2016-2020, 2012-2016, 2008-2012, 2004-2008. ASP.NET WebForms with image-map by county. The `?Judet=CJ` fetch returned the shell without a visible senator table in my text extraction: **senator list per county not verified** (probably postback/JS). | HTML | maybe (needs a browser-style or viewstate scrape) |
| Bills `https://www.senat.ro/legis/lista.aspx` | 200. Table with number, title, stage, and the initiators inline ("Roman Florin-Claudiu - deputat PNL", "... senator AUR; ..."), so initiator counts per party/person are derivable. | HTML | maybe (best source for initiators incl. both chambers) |
| robots.txt | 404 (none). Terms page: not found (`Termeni.aspx` 404); a data-protection footer cites OUG 13/2012 and GDPR. Licence not verified. | - | - |

Senate has fewer mandates per county (2-4 senators plus București, Diaspora).

## 3. Open datasets, community projects

| Source | Link status | Content, freshness, licence | Group | Verdict |
|---|---|---|---|---|
| data.gov.ro CKAN search `deputati`=0, `senat`=3, `camera deputatilor`=4, `parlament`=3 | 200 | Only election result packages (see below) plus gender-participation tables; no MPs, bills or votes dataset | - | no |
| AEP parliamentary results on data.gov.ro: `alegeri_parlamentare_2016` (OGL-ROU-1.0, 2017-01-12), `alegeri-pentru-camera-deputatilor-si-senat-2012` (OGL-ROU-1.0), `alegerea-senatului-si-a-camerei-deputatilor-din-6-decembrie-2020` (CC-BY-4.0). Already in the elections notes | 200 | CSV per polling station, county/circumscription results, 2012 also colegiu statistics (XLS). Gives candidate/party seats basis, not the sitting MPs | A | use (for "who won" per county, cross-check with cdep lists) |
| parlament.openpolitics.ro ("Parlament Transparent", Median Research Centre) | `parlament.openpolitics.ro` connection failed (000); `parlamenttransparent.ro` 000; openpolitics.ro home 200 and still shows a "Parlament Transparent" entry, footer "(c) 2012 - 2026 Median Research Centre"; `/parlament-transparent/` 404 | Site alive, the parliament tool not reachable | - | no |
| votulparlamentarilor.ro | 000 (no connection) | not reachable | - | no |
| EveryPolitician Romania deputies (mySociety) `https://data.mysociety.org/datasets/everypolitician-romania-deputies/` | 200 | Popolo data; legislatures 2012-2016 and 2016-2020 (from "2016-12-20"); frozen (EveryPolitician ended); licence text not extracted | A | no (stale) |
| Romanian ParlaMint `https://romanian-parlamint.github.io` | 200 | Documentation of a parliamentary debate corpus (2015-2020 listed); "work in progress" per search result; licence not verified | D/E | no (text corpus, not county data) |
| GitHub scrapers: `gabriel-a-rsch/CdepScraper` (MIT, pushed 2025-08-13, legislative process of the Chamber), `victor-nitu/cdep_ro_voting_scraper` (no licence, 2022) | API 200 | Evidence the HTML/XML is scrapable; code only, no data | E | maybe as reference (MIT one) |
| Funky Citizens, Code for Romania, Expert Forum | not found in search for a roll-call or MP dataset | not verified | - | - |

## 4. Local-election link (implication)
- Mayor/county-council party: AEP local results 2008-2024 (see elections and spending-politics notes). County MP party comes from the lists above, so "party alignment" is a pure join on county: share of county MPs (by party, at election and now) vs share of mayors by party, per cycle. SIRUTA not needed; county code needed (circumscription nr. = alphabetical county order 1..41; verify against Locatrix county ids; Ilfov 25, București 42, Diaspora 43).
- Laws about local administration or UATs: from bill titles (keyword tagging: "unitate administrativ-teritorială", "comuna", "oraşul", "Legea nr.273/2006 finanţelor publice locale", "Legea 215/2001/Codul administrativ"). Titles name a locality only for status changes; matching to SIRUTA by name is fuzzy: show as a linked list, not a metric. Not verified how many bills name a locality.

## 5. How Locatrix could show it
- County "Representation" panel (group C): current deputies and senators (name, party at election, party now, group, link to the official cdep/senat page), plus counts from the member page: bills initiated, of which promulgated, questions/interpellations, speeches; per-legislature switch 2008-2024. Wording neutral: "initiated", "promulgated as law", no ranking words, with a note "counts are from cdep.ro, official record; initiating many bills is not a measure of quality or of work for the county".
- Attendance/votes: derive "share of recorded plenary votes in which the member's vote is recorded (DA/NU/ABS)" from the XML. Caution: "-" may mean absent or not voting; the semantics not verified; label as "recorded votes", not "attendance".
- Alignment time series per county: MP party shares vs county-council president and mayors per cycle (AEP).
- Build: pipeline step fetches ~43 county pages x 5 legislatures + ~330 member pages per legislature (~1,700 requests once, then incrementally) and the XML per vote (thousands per legislature: batch, cache; ~22 KB each). Store only the official aggregates and the member's official page URL.
- Compliance: names of MPs in office are public-official data; publish role-related official activity only. Skip birth date, personal addresses, CV, declarations (robots disallows /declaratii/).

## Recommendations
1. **County representation lists (cdep circumscription pages + member counters)** for legislatures 2008-2024. First step: write a polite fetcher for `structura2015.ce?idl=1&cir=1..43&leg=<y>` and the member page counters, parse into a county x legislature x member table (name, party at election, party now, group, bills initiated/promulgated); ask the owner to confirm the cdep terms (non-commercial reuse with source) before publishing; link to the official pages.
2. **Party alignment county MPs vs mayors/council**, using the AEP results already planned. First step: map circumscription nr. to Locatrix county ids and compute party shares per cycle for MPs and mayors; no new licence issue beyond AEP.
3. **Votes XML to "recorded votes" per member/county** (and optionally Senate bill initiators). First step: pull the XML for a sample of 50 votes (`evot2015.xml?par1=2&par2=<idv>`), confirm the meaning of "-", name-matching quality with the county list, and whether older legislatures' idv ranges still answer.

## Not verified
- Licence of senat.ro content; Senate per-county senator tables (page shell only); how to page the Senate WebForms.
- Whether `structura2015.ce` works for `leg=2016` and `2012` (2020 and 2008 verified).
- Date history of party/group changes; whether member page "Mandate" lets one reach previous-legislature pages by idm.
- Roll-call XML for legislatures before the current one; meaning of VOT "-"; Senate votes (Senate `CAMERA` value and a separate vote XML not looked for).
- Bill detail page fields (initiators list, adopted/rejected) on cdep; counts of bills naming a locality.
- ParlaMint licence/years; whether parlament.openpolitics.ro is permanently down (connection failed from here once).
- Politeness note: ~40 requests made in total; no heavy download.
