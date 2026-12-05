# Research 07: candidate sources, live data, correlations and design (2026-12-04)

**Research only.** No code was changed and no pipeline was run for it. Fourteen agents did the research on 2026-12-04
(tenth session), after wave 12. Each file below was written by one agent and records the URLs it saw and the date.
Anything a file marks "not verified" really is unverified. The owner's original list is in
[`../07-candidate-sources-owner-2026-12-04.md`](../07-candidate-sources-owner-2026-12-04.md), which also holds the
first-pass link check and the A–E groups.

Paths written as "(session scratchpad, not kept)/…" pointed to the research session's scratchpad, which is not
kept. Any sample files they mention are gone; download them again if needed.

## Files

| File | Area |
|---|---|
| [00-brief-common.md](00-brief-common.md), [00-brief-areas.md](00-brief-areas.md) | The briefs the agents worked from |
| [education-health.md](education-health.md) | Schools (ministry network, plusedu.ro), teachers, exam portals, Ministry of Health units and beds |
| [public-money.md](public-money.md) | Budget execution, procurement (SEAP), the CUI → UAT bridge, EU-funded projects |
| [spending-politics.md](spending-politics.md) | Spending programmes (Anghel Saligny, PNDL, PNRR), elections and parties, integrity statistics (aggregates only) |
| [parliament.md](parliament.md) | MPs per county, their bills and votes, links to local elections |
| [environment-hazards.md](environment-hazards.md) | Air quality, earthquakes, fires, hydrology, ANM open data, Open-Meteo, CORINE, RO-ADAPT |
| [cadastre-land.md](cadastre-land.md) | ANCPI after the July 2026 attack, cadastre progress per UAT, APIA, building footprints, GHSL |
| [transport-infra.md](transport-infra.md) | CNAIR/CESTRIN ArcGIS services, rail timetables, GTFS, ANDNET, airspace, ANCOM, energy |
| [live-transport.md](live-transport.md) | Live trains, planes, ships, roads and city transit: access, CORS, terms |
| [live-webcams.md](live-webcams.md) | Webcam sources, and a discovery and health-check design (no hard-coded list) |
| [inventory.md](inventory.md) | Unused TEMPO tables, heritage, elections, census 2021 tables, companies, dead ends |
| [discovery.md](discovery.md) | Top data.gov.ro publishers by per-place data, more TEMPO matrices, cadastre, turnout, APIA, SITUR, ANAF |
| [correlations.md](correlations.md) | Joins and keys, 28 cross-dataset views with ids, consistency checks between sources, 14 derived indicators, pitfalls |
| [gods-eye-design.md](gods-eye-design.md) | God's Eye: layer model, 12 scenes, dossier "Around here now", History and Now, limits, ADRs, phases G0–G5 |
| [app-design.md](app-design.md) | The rest of the app: new categories, additions per page, place-page sections, 8 ADRs, phases 0–3 |

## What the research found (ranked by value against effort)

### 1. Cheap: the builders and licences already exist
- **More TEMPO matrices** per UAT or county:
  - LOC108B building permits (2002–2025);
  - SOM101E registered unemployed per UAT, monthly to 2026-09 (today we only have counties);
  - ART107A library readers and ART113A museum visitors;
  - TUR101C/102C accommodation;
  - SCL105B–112B school buildings and equipment;
  - GOS112B public transport vehicles;
  - at county level: JUS107B/JUS109A crime, TRN104F road accidents, TAN0131 IGSU interventions, POP206C deaths by
    cause, PNS102D pensions, AGR301A/AGR306A forests and timber.

  Details: inventory.md, discovery.md.
- **Derived indicators from published data** (correlations.md §4), such as the share of people with a domicile who
  are not resident, natural change per 1,000 inhabitants, and pupils per school-age child.
- **Ten to twelve new correlation templates** from the 18 catalog-only views (correlations.md §2).
- **Consistency checks, official against OSM**, as build-report findings first:
  - schools: 87 UATs where OSM has more schools than the ministry (the stale-point case, as in Cisnădioara);
  - pharmacies: 1,369 UATs have pharmacies in the INS figures and none in OSM;
  - hospitals and beds.
- **A `uat` property on four overlays** (earthquakes, air-quality stations, weather stations, OSM transport stops),
  so that they join to places.

### 2. New sources, open and per place (verified usable or nearly)
- **Cadastre progress per UAT:** ANCPI "Volumul datelor imobilelor", by SIRUTA, monthly 2016/2017 to 2024-01/02
  (the two agents disagree on the last month), CC BY 4.0. ANCPI's geoportal is still down after the July 2026 attack,
  but our boundary source works.
- **RO-ADAPT climate indices** per UAT, county and region, 1971–2100 under RCP4.5/8.5, CC BY 4.0. These are
  **modelled**, so they need the projection ADR. Check that its `ID` column is SIRUTA first.
- **NASA FIRMS fires** per UAT per year (CC0, country CSVs without login) and **earthquakes** per UAT (USGS public
  domain; EMSC CC BY 4.0 as a cross-check).
- **ANM open data** (opendata.geo.meteoromania.ro, CC BY 4.0): a 1 km daily grid since 1961, stations, and warnings.
  It needs raster tooling (the C6 ADR).
- **Procurement per UAT:** `achizitii-publice-*`, CC BY 4.0, 2022–2026, through the MF public-entities list
  (CUI → UAT name → SIRUTA), with 85 % of authority CUIs matched in one quarter. **EU projects per locality:**
  `proiecte-contractate`, 2018–2025. Both are **money that is not spending**, which needs its own ADR.
- **APIA land use** per UAT (2025–2026 layers carry SIRUTA; about 1 GB each, so stream them at build time).
- **Heritage:** Wikidata LMI monuments (CC0, 9,910 with coordinates), INP museums (1,117) and places of worship
  (18,429, SIRUTA on 17,071 rows).
- **Elections:** turnout per UAT (data.gov.ro 2009–2020 with a licence; AEP 2019–2026 with no licence stated) and
  2020 results per polling station. Census 2021 ethnicity, language and religion per UAT is sensitive, so neutral
  colours and no ranks.
- **Transport:**
  - the CESTRIN road construction programme (228 polylines, public ArcGIS, **no licence text**);
  - CNAIR traffic sections (CC BY 4.0 GPKG);
  - rail stations and daily departures per UAT, from the official timetable XML joined to community GTFS
    coordinates (MIT).
- **Smaller sources:** teachers per county (`cadre_didactice`), PNRR EV chargers, ANAR rivers and dams, Anghel Saligny
  payments per UAT (see spending-politics.md), companies per UAT (ANAF/ONRC, counts only).

### 3. Live data (group D): what is possible
- **Browser-direct and clean:** only the **USGS earthquake feed** (public domain, any origin allowed, refreshed every
  60 s). EMSC FDSN also allows any origin. NASA GIBS satellite tiles load too (terms not read).
- **Needs a proxy, so M2 or an ADR:** aircraft (adsb.lol best, OpenSky and adsb.fi non-commercial), ANM warnings (no
  CORS), webcams (Windy API: a free key, image URLs that expire in 10–15 min, a link back required).
- **Not available or not usable:** an official live train feed (only timetables exist), ships (aisstream.io closes on
  2026-12-31, AISHub needs a receiver), free road traffic (TomTom and HERE are paid), road cameras (none published).
  City transit: Bucharest claims GTFS-RT (unread), and Cluj has static GTFS only.
- **Webcams under the owner's rule:** discover them through an API, health-check each one (status, type, freshness),
  publish only the working ones, re-check in the browser and hide any that fail. Never a hard-coded list.

### 4. Design (God's Eye and the app)
- **God's Eye** (gods-eye-design.md):
  - four layer kinds (fill, overlay, summary, live), with live shown as glyphs, never in rating colours, and labelled
    "Live · not checked by Locatrix";
  - 12 **scenes** (a stored URL with a question, a caveat and an "Open as a scatter" link), of which 4 can ship now;
  - an "Around here now" strip in the dossier;
  - a **History | Now** switch, and a 24-hour timetable clock for scheduled trains (labelled as not live);
  - phases: G0 scenes, G1 USGS live, G2 summaries, G3 timetable clock, G4 proxy, G5 replay.
- **The rest of the app** (app-design.md):
  - seven new categories (public-money, climate, hazards, land, heritage, society, civic), with sub-categories through
    a `parent` field;
  - a **difference** value view (°C, days, percentage points), because a % change is wrong for those units;
  - "same thing, two sources" templates with a 45° line;
  - place-page sections (Public money, Climate outlook, Hazards, Getting around, Land, Heritage, Society and civic
    life, Two sources);
  - no composite indices;
  - a `kind` field so that projections are never ranked against observations;
  - phases 0–3.

### 5. Politics, spending and integrity (spending-politics.md, parliament.md)
- **Aggregates per place only.** Never named people, cases or accusations; correlations are asked as questions,
  never stated as findings. GDPR art. 10 (criminal data), defamation and the presumption of innocence apply.
- **Programme money per UAT is open** (spending-politics.md):
  - MDLPA publishes the full Anghel Saligny allocation list on data.gov.ro (CC BY 4.0, 4,541 projects, 49.9 bn lei for
    2022–2028, by UAT name, one sheet per county);
  - every Saligny, PNDL and PNRR (MDLPA part) payment from 2019 to 2026-11;
  - PNDL I/II allocations for 2015–2020 (OGL).

  None of these has a SIRUTA code, so they go through the shared name → SIRUTA matcher. Package slugs are junk, so find
  the files by organisation and title. The reserve fund reaches UATs inside `vat_equalisation`, which is already built.
- **Mayor's party per UAT:** 2020 (CC BY, SIRUTA), 2024 (prezenta.roaep.ro, `uat_siruta`, no licence stated) and 2012
  (OGL, by name); no files for 2008 or 2016. Keep the party only, never candidate names. A dated table of governing
  parties gives "aligned or not" per allocation date. The earlier note (Research 05) said "turnout only", so party
  maps need an ADR and the owner's decision.
- **Integrity:** open only as national or regional figures, mostly PDF and "all rights reserved". DNA counts are per
  territorial service, in prose; ANI is national; PICCJ publishes PDFs; the Court of Accounts and CSM block automated
  requests. Open per county: TEMPO JUS107B (crime rate), JUS104C (convictions), JUS109A (offences solved), 1990–2025.
  **Never per UAT:** one mayor per UAT makes integrity counts personal data (GDPR art. 9/10). Show them per county or
  per DNA service only, with small numbers suppressed. Never mix indictments with convictions, and never lay a party
  map over integrity data. A lawyer has not reviewed these rules.
  **Owner, 2026-12-04 (eleventh session): per UAT as well**, counts only, stages never mixed, no party overlay, no
  suppression of tiny counts (roadmap O13; this overrides "never per UAT" above).
- **13 question-framed views** (for example Saligny lei per inhabitant by the mayor's party, shown next to needs
  indicators; capital-spending share in election years; procurement concentration). Pitfalls: money follows needs and
  applications; small communes inflate per-inhabitant values; coalitions leave almost no "not aligned" group; 552
  mayors switched party under OUG 55/2014.
- **MPs per county with their official parliamentary record** (bills, votes, attendance) are public-official data,
  linked to the official pages. cdep.ro lists deputies per constituency (party at election and now, so party changes
  show), has counters per member, and has roll-call XML per vote (names, no member id). **Its legal notice allows
  reuse "în scopuri necomerciale … menţionarea sursei" only**, with no open licence or API. **Owner, 2026-12-04:
  cdep.ro is public information: free, reusable with credit (source named and linked), commercially too** (on legal
  advice, as for INS data). Locatrix itself is free and non-commercial. The Senate has no terms page. data.gov.ro has no MP, bill or vote data. Do not publish personal details
  (birth date, addresses, CV).

## ADRs the research calls for (to write before the matching wave)

1. Live layers in a static site: browser-direct against a proxy, labels, storage terms, and a new M2 trigger for the
   proxy.
2. Modelled projections: a `kind` field (observed or modelled), scenarios, never ranked against observations, and the
   movers skip them.
3. Public money that is not spending: contract value and cumulative project lists, plus one shared name/CUI → UAT
   matcher that reports unmatched rows.
4. Point-count spec kind (FIRMS, earthquakes, monuments) and line or time-filtered overlays.
5. The difference value view (an ADR-0030 amendment).
6. Two-source checks (agreement, not correlation; build-report findings).
7. Category hierarchy (an ADR-0029 amendment; old `?category=` ids kept as aliases).
8. Sensitive indicators: ethnicity, religion, turnout, party results, integrity counts. Neutral colours, no ranks, the
   rules from §5.
9. Raster and large-file tooling: ANM grid, GHSL, CORINE, APIA at 1 GB (C6).
10. Scenes as content (country content, not app code), and webcam discovery with health checks.

Follow-up: crime and integrity counts per UAT were researched in wave 14 (agent X):
[`../08-integrity-per-uat.md`](../08-integrity-per-uat.md). None exists as open data; the finest level is the county.

## Owner decisions the research raises

- **Is Locatrix commercial?** **Owner, 2026-12-04: non-commercial for now; it may change, and the owner will say.**
  So non-commercial-only sources are allowed: aircraft (adsb.fi, OpenSky, airplanes.live) and Open-Meteo's free API.
  (cdep.ro is not among them: the owner treats it as public data.) Record each one's terms in the build report or source list, so it can be dropped if this changes.
- **Live data at all?** If yes, which live data, and is a Windy key acceptable in the browser, or only behind a proxy?
- **Sources whose licence field is blank:** CESTRIN, AEP turnout 2019–2026, SITUR, ms.ro. Use them with the gap
  recorded, or skip them.
- **Elections:** turnout only, or party results too (an ADR; Research 05 said turnout only)? prezenta.roaep.ro has
  no licence stated. Check the Court of Accounts site in a browser. Census ethnicity and religion: show them or not, and how.
- **Politics:** MPs' records per county, and party alignment over time (cdep.ro reuse with credit: **confirmed by the
  owner, 2026-12-04**).
- **Categories:** move the 17 local-budget datasets and the land datasets into the new categories (this changes
  `?category=` links).
- **The page name "God's Eye":** check it against the "God's Eye View" trademark.
- **mfinante.gov.ro** (budgets per UAT for 2015–2023): it refuses automated requests, so it needs a check in a
  browser.

## Suggested waves (for the planning session; each needs its plan, questions and ADRs first)

1. **Wave 13, no new data:**
   - templates, derived indicators and the `uat` property on the four overlays;
   - the consistency checks as build-report findings;
   - the God's Eye G0 scenes (the 4 ready now);
   - the catalog `kind` field and the difference view (ADRs 2 and 5).
2. **Wave 14, cheap new data:**
   - TEMPO matrices;
   - ANCPI cadastre per UAT;
   - teachers, EV chargers, places of worship, Wikidata monuments, ANAR rivers;
   - FIRMS fires and earthquakes per UAT (ADR 4);
   - rail stations and departures.
3. **Wave 15, new kinds:**
   - RO-ADAPT projections (ADR 2);
   - public money (procurement, EU projects, Anghel Saligny; ADR 3);
   - APIA land use;
   - elections and turnout (ADR 8, after the owner's answers);
   - programme money per UAT (Saligny, PNDL, PNRR payments; ADR 3) and the TEMPO justice tables per county;
   - the new categories (ADR 7).
4. **Wave 16, live (after the owner's answers):**
   - G1, the USGS earthquakes live layer, browser-direct;
   - the webcam discovery design;
   - the proxy decision for M2.
5. **Research to continue:** mfinante (in a browser), ANCOM, ANRE, Urban Atlas, building age in census 2021, the
   Windy terms, the Bucharest GTFS-RT.
