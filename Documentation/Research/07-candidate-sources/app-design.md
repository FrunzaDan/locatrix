# app-design: the researched static data (groups A, B, C) in the rest of the app (design research, 2026-12-04)

Read (read-only): `ai_docs/index.md`, `web-analytics.md`, `web-views.md`, `place-page-search.md`, `web-structure.md`,
`src/UI/public/data/catalog.json` (11 flat categories, 124 datasets, 11 overlays; one `category` string per dataset or
overlay; `CategoryInfo` = id + name, ADR-0029), `environments/country-content.ts`, `correlation-templates.ts`
(22 templates), the roadmap and ADR list, and every research file in this folder. God's Eye is covered by
gods-eye-design.md and is only linked here. Design only, no browsing. Never states a result: views ask and point.

**Status keys.** `E` = in the catalog today (ids checked 2026-12-04). `V` = candidate verified usable in a research file
(link, format, ids and licence quoted). `P` = partly verified (licence, columns or the join to SIRUTA not yet proven).
`N` = not verified or blocked. An idea is only as ready as its weakest input.

## 0. Short answer
- The app already has nearly every tool the new data needs: category tiles, the dataset list, Explore with value views
  and the period player, place pages from place files, correlation 2D/3D with templates, and downloads with credits. A
  new A or C dataset with the right category shows up on every page **with no UI work**.
- Four things are new and need an ADR before they ship: (1) **modelled projections** (RO-ADAPT: future periods to 2100,
  scenarios, model spread); (2) **money that is not spending** (contract value, cumulative EU project lists, matched to
  UATs by name or CUI); (3) **two sources for one thing** (official vs OSM) shown as agreement, not as a correlation;
  (4) **sensitive identity and civic data** (census ethnicity and religion, election turnout): neutral colours, no ranks.
- One new value view is needed: **difference** (an absolute change: °C, days, percentage points). A % change is wrong
  for temperatures and for shares.
- No composite index (§3.3).

## 1. Category map
Today: demographics 23, economy 23 (17 of them local budgets), labour 9, education 10, health 26, infrastructure 13,
housing 8, environment 2, transport 6, administration 2, tourism 2. Overlays use the same ids.

### 1.1 Categories (catalog ids; names translated per ADR-0029)
| Category | New? | Holds (status) |
|---|---|---|
| `public-money` "Public money" | new; moves the 17 `ro-local-budget-*` sets out of `economy` (owner OK needed: `datasets?category=economy` links change) | local budgets 1999–2014, 2024 E; procurement per UAT 2022–2026, SEAP + MF CUI bridge (P: 85 % of CUIs found, name → SIRUTA not run); EU projects per locality, MIPE lists (P: name match); PNRR-funded EV chargers per UAT (V, CC BY, names); 2015–2023 budgets N (mfinante unreachable) |
| `climate` "Climate" | new | ANM 1 km daily grid 1961–2026 (V licence; needs a NetCDF reader, C6); RO-ADAPT indices per UAT 1971–2100, RCP4.5/8.5 (V licence; `ID` = SIRUTA P); `weather-stations` overlay E (moved from environment) |
| `hazards` "Hazards" | new | `ro-flood-zone-share`, `ro-flood-zones`, `earthquakes` E (moved); earthquakes per UAT per year (C, USGS V; EMSC P); fire detections per UAT per year (C, FIRMS CC0 V; URL stability P); MDRAP seismic-retrofit payments N; RO-Alert messages N |
| `environment` | kept | air quality E, protected areas E; landfills (ANPM) P; wastewater compliance P |
| `land` "Land and buildings" | new | `ro-uat-area`, `ro-uat-land-fund` E (moved from administration); cadastre: registered area and plots per UAT, monthly 2017–2024-02 (V, CC BY, SIRUTA); APIA agricultural blocks and declared parcels per UAT 2025–2026 (V, CC BY, SIRUTA, 1–1.6 GB inputs); GHSL built-up (P); CORINE (N, 503); Microsoft footprints (P); ANCPI property sales per county (V); building permits per UAT, TEMPO LOC108B 2002–2025 (V) |
| `transport` "Transport and mobility" | kept, renamed | E: OSM fuel/charging, stops, vehicles; rail stations and trains per day per UAT (P: station coordinates come from a community GTFS export); motorways built or under construction, CESTRIN (P: no licence text); traffic flows on main roads, CNAIR noise map (V); public-transport vehicles, TEMPO GOS112B, 222 places (V) |
| `heritage` "Heritage and culture" | new | monuments, Wikidata LMI subset 9,910 with coordinates (V, CC0; about a third of the official list); museums, INP guide 1,117 (V, OGL; addresses only); places of worship by denomination, INP 2014 snapshot (V, OGL, SIRUTA on 93 %); archaeological sites, RAN (P); library readers ART107A, museum visitors ART113A (V, TEMPO) |
| `society` "Society" | new | census 2021 ethnicity, mother tongue, religion per UAT (V files; name matching like table 1.03); minimum-income beneficiaries per county 2018–2023 (V, OGL); pensioners and average pension per county (TEMPO PNS101D/102D, V) |
| `civic` "Civic life" | new | election turnout per UAT 2009–2020 (V, CC BY, `UAT_SIRUTA`); owner decision C7 already says turnout only, no party maps |
| `safety` "Safety and justice" | new | crimes solved per county 1990–2025 (TEMPO JUS109A, V); IGSU interventions per county 2008–2025 (TAN0131, V); court statistics (P) |
| `education`, `health`, `labour`, `housing`, `tourism`, `economy`, `infrastructure` | kept | teachers per county (V); units and teachers per UAT (SCL101C/104D, V); MS beds by specialty (P); deaths by cause per county (POP206C, V); registered unemployed per UAT monthly 2010–2026 (SOM101E, V); accommodation per UAT (TUR101C/102C, V); firms per UAT by CAEN (ONRC, V licence, DPIA pending, C7) |
| `administration` | kept or folded into `land` | nothing left after the moves: drop it, keeping the old id as an alias |
| `energy-telecom` | only once 2 datasets exist | ANCOM coverage N; ANRE prosumers per county N |

### 1.2 Sub-categories
With about 16 categories and 170 or more datasets, Explore's indicator select and the dataset list need a second
level. **A:** an optional `parent` on `CategoryInfo` (an ADR-0029 amendment), e.g. Public money → Local budgets /
Procurement / EU funds, Climate → Observed / Projected. **B:** flat categories with tags as filter chips. Recommend A;
tags stay free text. Old category ids keep working as aliases, like `formerIds` (ADR-0023).

### 1.3 Added from discovery.md (where each goes)
| Candidate | Category | Status |
|---|---|---|
| Anghel Saligny payments per UAT (`plati-anghel-saligny-*`, value, state share, progress %) 2023–2024; PNDL 2019–2021 | public-money | V (CC BY, UAT names); PNDL P |
| ANAF identification + annual accounts per CUI → active firms, turnover, employees per UAT; also a second CUI → UAT bridge | economy (firms), public-money (bridge) | V licence; 2 × 435 MB, not UTF-8 (P) |
| Turnout 2024–2025 per polling station (`prezenta.roaep.ro` CSV, SIRUTA, by sex and age) | civic | P: no licence text found; 2009–2020 on data.gov.ro is V |
| Crime rate per 100,000 (JUS107B), people convicted (JUS104C), road accidents with injuries (TRN104F), per county | safety | V (TEMPO) |
| Forest fund by species, wood harvested per county (AGR301A, AGR306A) 1990–2025 | land | V (TEMPO) |
| APIA LPIS: SIRUTA in every polygon's DBF, so farmland per UAT needs **no geometry** (55 MB compressed DBF) | land | V licence; SIRUTA per row P (package note only) |
| SITUR classified accommodation, 32,346 units, daily, includes struck-off units | tourism | P: no licence text; publish counts only (personal names) |
| ANAR hydrography: rivers, lakes, reservoirs, dams, dikes | environment (overlay) + hazards (dikes, dams) | V (CC BY) |
| ANPM IPPC installations (addresses) | environment | P (no coordinates) |
| AFIR farm payments by locality | — | no for now (no licence, personal names) |

## 2. Page by page
### 2.1 Dashboard (`countryContent.dashboard`)
- New category tiles appear by themselves. A tile says "includes modelled data" when its category holds a projection
  (needs the field from ADR 1, §4).
- Biggest movers skip projections, cumulative snapshots (EU lists by cut-off) and snapshot-only sets: a scenario
  year is not news. The rule goes in `moverPeriods`.
- A "Data checks" tile showing open consistency findings from the build report (schools OSM vs ministry: 87 UATs
  where OSM has more, correlations.md §3), linking to Data operations. No public "quality score".
- Featured KPI or ranking candidates (country content, only once published): registered land share (cadastre, V);
  building permits per 1,000 (V); turnout of the last election (V, neutral colours).

### 2.2 Datasets list and dataset page
- Filters: category (and parent); **kind** = observed / modelled projection / computed by Locatrix / mapped by the
  OSM community / administrative register; licence family (CC BY, OGL-ROU, ODbL, CC0, US public domain,
  CDLA-Permissive-2.0); level.
- Dataset page boxes: "What is counted" (contract value at signing, by the authority's seat; EU payments
  cumulative to a cut-off; FIRMS detections include stubble burning); "How places were matched" (SIRUTA / name + county
  / CUI → UAT / point-in-polygon) with the match rate and unmatched count from the build report; "Scenario and model
  spread" for projections; "Snapshot of <date>" for stale lists (places of worship 2014, CESTRIN parking 2020).
- Credits: the FIRMS acknowledgement sentence, "RO-ADAPT / ANM", the GHSL citation (Pesaresi et al. 2024), Wikidata
  CC0 with "subset of the official list", and "licence not stated" for CESTRIN if the owner accepts it.

### 2.3 Explore
- Scenarios: as separate indicators (`tasmean_rcp45`, `tasmean_rcp85`) in phase 1, so no URL change; a scenario select
  beside the period select later.
- Projection legend: "Modelled (RCP 4.5), ensemble median; not a measurement"; dashed legend frame; the player's
  track marks the last observed year.
- Value views: per inhabitant and per km² work as they are for sums (procurement lei, EU payments, fire detections,
  quakes, registered plots, monuments, firms). Per km² suits detections and quakes. Change and per inhabitant stay
  off for projections and cumulative snapshots. The new **difference** view goes to temperatures, days and shares.
- Sensitive indicators (ethnicity, religion, turnout): a neutral sequential scale, no better/worse; ranks and band
  ranks hidden.

### 2.4 Analytics
- Compare (up to 6 places): a projection as a band (RO-ADAPT p25–p75 or p01–p99 columns) around its median; ANM's
  observed line in a different style; never one joined line. Lines cross the 2015–2023 budget gap as a gap.
- Correlation: the 18 catalog-only questions of correlations.md §2a (ids and periods checked there) can be added
  today; #19–#28 follow their join steps.
- New template kind **"same thing, two sources"**: X official, Y OSM or a second agency, with a 45° line instead of a
  trend line. The reading is about agreement (points above or below the line, both dates), not r. Ready now (all E):
  `ro-school-network/education_units` vs `ro-osm-schools/schools`; `ro-health-units-uat/hospitals` vs
  `ro-osm-health-facilities/hospitals`; `ro-health-units-uat/pharmacies` vs `ro-osm-pharmacies/pharmacies`;
  `ro-hospital-beds-uat/hospital_beds` vs `ro-ms-hospital-beds-county/hospital_beds` (nuts3).
- New reading warnings: X and Y share a denominator; one axis is modelled; the periods are more than 5 years apart;
  n is a selected subset (320 towns, 768 UATs with beds); an axis is a sensitive identity indicator.

### 2.5 Place pages (`/places/:id`)
Category cards appear by themselves. Composed sections (new UI), each hidden when its inputs are missing:
| Section | Content (status) |
|---|---|
| Public money | budget per inhabitant 1999–2014 and 2024 with the gap drawn (E); procurement per inhabitant per year 2022–2026, "of which the town hall / schools / hospitals" (P); EU projects: count, value, paid, cut-off date (P); PNRR chargers (V); one caveat line |
| Climate outlook | observed normals 1961–1990 and 1991–2020 (ANM grid, V once the reader exists); 2021–2050 and 2071–2100 under two scenarios (RO-ADAPT, V/P): mean temperature, tropical days, heat-wave days, dry spells; "modelled" badge |
| Hazards | flood-zone share and residents in flood zones (correlations D13: census grid × IGSU, E inputs); quakes M ≥ 3 within N km per decade (C, V); fire detections per year sparkline (C, V); seismic retrofit payments (N) |
| Getting around | stations in the UAT and trains per day (P); distance to the nearest station from the census grid (P); motorway km opened or under construction in the county (P); OSM stops, fuel and EV (E) |
| Land | registered (cadastre) share of area inside and outside the built-up area, monthly to 2024-02 (V); farmland by APIA use (V); land fund 1990–2014 (E); building permits trend (V) |
| Heritage | monuments with coordinates (Wikidata subset, V) as a short list linking to God's Eye; museums and visitors (V); libraries and readers (V); places of worship by denomination, 2014 (V) |
| Society and civic life | ethnicity, mother tongue, religion as full bars of every group, with no "stand-out" (V); turnout per election 2009–2020 as a sparkline (V) |
| Two sources | official vs OSM counts here (schools, hospitals, pharmacies) with both dates and "why they differ" (E) |

Ranks: projections are ranked only within their own scenario and period, never against observations; stand-outs
leave out projections, sensitive indicators and money whose name match is partial.

### 2.6 About / methodology (`utils/methodology.ts`, from the catalog)
New subsections: observed vs modelled; how name and CUI matching works, with the rates; "contract value is not
spending"; event counts (point-in-polygon, border effects, FIRMS filters); the two-source checks; sensitive
indicators and why they have no colour direction; new licence families (CC0, US public domain, CDLA-Permissive-2.0).

### 2.7 Period player and time
- Future periods: play stops at the last observed year unless the reader picks the projection track; the legend says
  "colours fixed over 1971–2100 (modelled)".
- 30-year windows (`1991-2020`) are periods of their own: the player steps windows, not years.
- Quarterly procurement: yearly sums on maps; quarters only on the dataset page. Monthly cadastre and unemployment
  (to 2026-09): the monthly rule that already exists (compare with a year earlier).
- Cumulative snapshots (EU lists by cut-off): labelled "as of <date>"; no % change between cut-offs.

### 2.8 Downloads (`utils/download-credits.ts`)
CSV note rows: scenario and "modelled projection"; match method and unmatched count; "contract value (not
spending)"; the FIRMS acknowledgement; the GHSL citation; "subset of the official list" (Wikidata). JSON `contents`
gives each indicator's kind. Nothing changes for ODbL.

## 3. Analyses across sources
### 3.1 Cross-source views (each asks; ids from correlations.md where E)
| # | Question | Inputs | Shape | Status |
|---|---|---|---|---|
| 1 | Do places losing pupils keep their schools? | `ro-education-per-capita` × `ro-school-population` % change; yearly `retea-scolara` files for closures | 2D + time | E (closures P: older years) |
| 2 | Are older villages farther from a hospital? | `ro-census-age-shares/share_65_plus` × `ro-osm-health-distance/hospital_beyond_20km_share` | 2D/3D | E |
| 3 | Who will live through the hot days? | RO-ADAPT tropical days 2041–2060 × share 65+ × green space | side by side, then 2D | P |
| 4 | Fires where farmland or forest dominates | FIRMS per km² × APIA farmland share × protected share | 2D + map pair | V (APIA heavy) |
| 5 | Procurement per inhabitant vs budget spending | SEAP per UAT × `ro-local-budget-per-capita/expenditure_per_capita` 2024 | 2D | P |
| 6 | EU project payments vs budget EU lines | MIPE per UAT × `local_budget_eu_projects_expenditure` | two sources | P |
| 7 | Did building follow the cadastre? | cadastre registered share × LOC108B permits per 1,000 | 2D, lag | V |
| 8 | Rail service and leaving | trains per day × `domicile_departures_per_1000` | 2D | P |
| 9 | Motorway opened, then jobs | CESTRIN opening year × `ro-employment-nuts3` change | before/after | P |
| 10 | Turnout and absent residents | turnout 2020 × absent-population share (correlations D1) | 2D | V |
| 11 | Culture where people stay | museum visitors, library readers × `ro-population-uat` change | 2D | V |
| 12 | Earthquakes and old buildings | quakes per county × census building age | map pair, not a scatter | N (age table not found) |
| 13 | Climate observed vs modelled history | ANM grid 1971–2005 × RO-ADAPT historical run | two sources | V/P |
| 14 | Chargers: OSM vs PNRR-funded | `ro-osm-fuel-charging/ev_charging_stations` × PNRR list | two sources | V |

### 3.2 Data quality and time views
- Two sources (build report first, then the template kind of §2.4 and the place-page section): schools, hospitals,
  pharmacies, beds, population (domicile vs census), births (INS vs Eurostat), USGS vs EMSC, ministry units vs TEMPO
  SCL101C, OSM vs PNRR chargers, OSM worship vs INP 2014. Never published as a ranked "completeness" value
  (correlations D9).
- Time: monthly cadastre progress 2017–2024 and unemployment per UAT 2010–2026 (player); before/after around a motorway
  opening or a school closure (two periods, the existing change view); the observed climate trend from 1961, then the
  projection, drawn apart.

### 3.3 Indices
Not now. A composite (e.g. "heat vulnerability" = tropical days × share 65+ × green space) hides weights the app cannot
cite. Phases 1–2 show **side-by-side panels**: the same places, one small map or column per input, each with its own
legend. If one is ever wanted: every input, weight and normalisation shown, inputs downloadable, labelled "Locatrix
composition", its own ADR and an owner decision. The 46-city cultural vitality index (INCFC, 2010–2016) could be
published as the source's own index, cited, not as Locatrix's.

## 4. ADRs and owner decisions
**ADRs** (number in order when written):
1. **Modelled projections**: an indicator `kind` (observed / modelled), `scenario`, future periods and 30-year windows,
   spread columns; "latest period" means the latest observed; colour reference = country value for the same scenario
   and period; no ranks across kinds (ADR-0009 and ADR-0015 amendments). Covers RO-ADAPT now and any later model.
2. **Public money and matching by name or CUI**: contract value vs budget execution vs payments; seat effect; nominal
   lei; one generic matcher (county + name → SIRUTA, villages rolled up to their UAT) that reports ambiguous and
   unmatched rows (the rule against dropping silently). Also used for EU lists, census 2.02–2.04, ONRC and museums.
3. **Event counts from point feeds** (C datasets): a `point-count` spec kind (point-in-polygon, per year, declared
   filters such as FIRMS confidence and type, border buffer), shared with God's Eye's time-filtered overlays
   (gods-eye-design.md §6.3).
4. **Difference value view** (ADR-0030 amendment).
5. **Two-source checks**: findings in the build report; the template kind; what the place page may show.
6. **Category hierarchy and new ids** (ADR-0029 amendment), with aliases for old ids in links.
7. **Sensitive identity and civic indicators**: neutral colours (an exception to the better/worse rule), no ranks or
   stand-outs, turnout only (C7), notes on small groups (ADR-0020 style).
8. **Raster and large-vector aggregation** (NetCDF, GHSL, CORINE, 1–1.6 GB APIA shapefiles): tooling and caching
   (C6 already open; ADR-0038 fingerprints).

**Owner decisions:** moving budgets to `public-money` and land sets to `land` (links change); sub-categories (A or B);
showing projections at all, and which scenarios; publishing procurement per UAT with "contract value" in the title;
the colour exception for sensitive indicators; whether census ethnicity and religion maps are wanted; accepting
CESTRIN's blank licence and dated snapshots (worship 2014, parking 2020); Wikidata's monuments as a labelled subset;
no composite index; ONRC after the DPIA (O9).

## 5. Phases
| Phase | What | UI work | Data status |
|---|---|---|---|
| **0: no new data** | correlations.md §2a templates; "two sources" as ordinary 2D templates (no 45° line yet); derived ratios D1, D7, D8 (ratio specs); `uat` on the four overlays without it (correlations D14); the "Data checks" dashboard tile | templates only; one tile | E |
| **1: new data, today's UI** | TEMPO per UAT (LOC108B, SOM101E, GOS112B, ART107A, ART113A, TUR101C/102C, SCL101C/104D); TEMPO per county (JUS107B, JUS109A, TRN104F, TAN0131, POP206C, PNS101D/102D, AGR301A/306A); ANAR hydrography overlay; ANCPI cadastre per UAT; teachers per county; PNRR chargers; minimum-income beneficiaries; places of worship 2014; Wikidata monuments overlay and counts; turnout 2009–2020 (after ADR 7); new categories (after ADR 6) | none (catalog only), except neutral colours | V |
| **2: new UI and ADRs** | point counts (FIRMS, quakes; ADR 3); difference view (ADR 4); RO-ADAPT with modelled labels, scenario indicators and bands in compare (ADR 1); procurement, EU funds and Anghel Saligny (ADR 2); APIA farmland from the DBF only; place-page composed sections; kind and licence filters; category parents; the 45° template kind (ADR 5) | yes | V / P |
| **3: heavy or unverified** | ANM grid (NetCDF), APIA 1–1.6 GB, GHSL, CORINE (503), ONRC (DPIA), census 2.02–2.04 name matching, rail and CESTRIN joins, MS beds columns, ANCOM, mfinante 2015–2023, building age | per item | P / N |

## Not verified
- Everything marked P or N above, from the source notes: the RO-ADAPT `ID` = SIRUTA; CUI → SIRUTA match rates;
  GTFS station coordinates; CESTRIN terms; CORINE and Urban Atlas access (503); mfinante 2015–2023; ANCOM and ANRE
  files; census building age per UAT; 2024–2025 election files and their licence; RAN columns; MS bed tables'
  columns; SITUR terms; SIRUTA in every APIA DBF row.
- The last ANCPI cadastre month differs between notes: 2024-02 (cadastre-land.md) vs 2024-01 (discovery.md). Check
  `package_show` before labelling the dataset.
- Not checked in code: whether `moverPeriods`, the rank code and `viewOptions` can tell a projection apart today (they
  cannot without the ADR 1 field: no such field in `IndicatorDefinition` or `TemporalResolution`, which is
  `annual|quarterly|monthly|snapshot`); whether `levelPlural`/category tiles cope with about 16 categories on small
  screens.
- The 30-year-window periods in the player, Explore's period select and the place files: not tested; they are period
  strings like the school year `2025-2026`, which already works.
