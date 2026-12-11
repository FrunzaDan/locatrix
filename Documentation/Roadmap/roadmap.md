# Roadmap

What is left to do and what waits for the owner. Done work: [history.md](history.md). Current state and known issues:
`ai_docs/status.md`. A prepared or running wave: `agent-plan-<date>.md` in this folder.

## Where we are (after UX waves 3–5, 2026-12-09)

Milestone 1 (static data platform) is done and well past its scope: 244 datasets (2,099 indicators), 26 overlays and 96
cited sources at country, region, county and UAT level (catalog of the wave 21 build); tabbed place and dataset pages with Overviews, category pages, a search palette, place previews and page transitions (ADR-0078/0079); twins, God's Eye,
Analytics (compare, correlation with a matrix, Groups, Links found, Gaps, "hard questions"), English and
Romanian, WCAG-checked; live earthquakes and scheduled trains in God's Eye. Still static (ADR-0001): no backend has been needed. Nothing is released yet.

| Milestone | Goal | State |
|---|---|---|
| M1 Static data platform | Real Romanian data end to end, every number cited | Done 2026-12-03 |
| M1.5 Public static release | Host, data out of git, Romanian reviewed | Owner-led; data bundle on (ADR-0039, `data-2026-12-10T05-35-48Z`) |
| M2 Platform backend | API, PostgreSQL/PostGIS, jobs, geography versioning, auth, a proxy for live feeds | When a trigger holds |
| M3 Private data, advanced analytics | Uploads, spatial joins, composite indices, a second country | Later |

M2 triggers (`Research/04-backend-assessment.md`): auth, uploads, spatial queries at run time, over ~10 MB per view,
admin-triggered imports, a source that cannot be reduced to aggregates at build time (O10), and a live source that
needs a key or a proxy (ADR-0053, proposed).

## Open work

**Done: the modularity plan** (phases 0–8, waves M1–M6, 2026-12-06; ADRs 0059–0064). Owner may overturn M4's layout
choices (ADR-0062 amendment), M5's `-points` overlay names (ADR-0063 as built) and phase 8's "not now" (ADR-0064, with
its revisit triggers). Its leftovers were closed in wave 20.

**Done: wave 24** (2026-12-09, `history.md`; ADR-0077 proposed, DPIA in Research 13): the business sector: ONRC
register (registrations, states, age, foreign parent, closures and stock from yearly snapshots), MF statements placed
by ANAF seats, INS/Eurostat business tables, link family `firms`, 12 examples, a scene, 3 two-source checks. Open,
**assumed** until the owner says: no small-count threshold; closures = removal from the register between yearly
snapshots (a firm moving county gets a new code and counts as closed: 33,716 such pairs by CUI 2021–2026; intervals of
309–394 days in 2020, 2022, 2024, 2025); today's seat for every past year; seat ≠ place of activity (Bucharest, Ilfov,
county seats inflated; every note says so); MF filers with no ANAF seat count nationally only (46 % of 2008 filers,
0.2 % of 2024 turnover: survivor bias before ~2015; older ANAF files 2018–2024 not read); MF 2025 still filling
(918,333 filers vs 968,703 in 2024) and Links found uses it as MF's latest period; MF 2025 by CAEN section left out
(Rev.2 and Rev.3 codes mixed); firms' money has no `MoneyBasis` (unit "lei, current prices", nominal in notes);
per-1,000 ratios have no development-region values (domicile population has no region rows); counties include firms
on no UAT (UAT → county sums info); 1990 registrations (79) left out; no foreign-parent ratio; Eurostat births above
ONRC company registrations (definitions differ; sole traders could be added with `plus`). Not opened in a browser, no
e2e. `RawStore` now refuses short bodies (owner).

**Done: wave 23** (2026-12-08, `history.md`; ADR-0076 proposed): CESTRIN road programme and roadside points,
SITUR registers. Open, **assumed** until the owner says: CESTRIN km opened per year not published (31 of 83
sections in use have no read year; month-and-year texts such as "SEPTEMBRIE 2020" could be read); a road drawn twice
in one stage counted once (137 km); place files +21 MB from 25 road indicators (fewer stage × class pairs possible);
SITUR zeros unflagged; no guides count (no place column; national only?); 17 ski slopes and 11 resorts named only by
an area left unplaced; the accommodation file is 4.9 MB raw (404 KB gzip). The 13 God's Eye e2e tests failing since
waves A–C pass again (full run 2026-12-09 after scoping two axe checks: 269 passed, 0 failed).

**Done: wave 22** (2026-12-07, `history.md`; ADR-0070 accepted, ADRs 0071–0072 proposed). Open from it: the local
data (climate break flag, notes) is not released (owner's word; `pack.sh` refuses `--keep` builds, reminds without a
full e2e pass); full desktop e2e 615 s vs the 480 s target (timetable, place-page, dark-mode, live, nearby; the place
page's whole-page axe); per-step reachability hashing of `Core/` (ADR-0071 option 3) if a `Core/` edit's 621 s full
build is still too long; Gaps weighting covers rates
only, percentages weighted by the whole population (notes say so).

**Done: wave 21** (2026-12-07, `history.md`; ADRs 0068 accepted, 0070). Open from it: a sourced cause for turnout above
100 % (the law note says only what is allowed); the `ro-climate-uat` 2026 year when complete; the Gaps gallery has no
theme filter (4 examples).

**Done: wave 20** (2026-12-06/07, `history.md`; ADRs 0065–0069). Open from it: catching up
loads the 2.5 MB density file (split `ro-population-density` per year?); twins' municipal file is 187 kB gzip; the
`points` kind has no decimal comma, thousands separator or XML; Ploiești's GTFS calendar (to 2080) is over the kind's
10-year limit; local budgets 2025 need a new layout; a monthly per-1,000 ratio needs a period rule; SCL109B's full
levels × forms cross not published.

Other candidates (each needs its licence checked by the agent):
- **Data:** CORINE land cover shares
  (ADR-0069 proposed: EEA services answered 503 on 2026-12-06 and twice on 2026-12-07, retry; the CLMS download login untried); business follow-ups (ANAF identification files 2018–2024 to place
  early MF filers; MF statements of NGOs, banks and insurers; CAEN Rev.3 mapping for 2025; ONRC authorised
  activities; insolvency bulletin; onrc.ro monthly statistics, down on 2026-12-09); Research 11's rest (ANRSC); noise contours of the noise maps (the roads layer holds only the sources).
- **Pipeline:** consistency checks for schools, pharmacies and hospitals (Research 11);
  a station-to-place index (so "Show departures" hides where there is no station); a byte size per overlay (for the
  "Points nearby" checkboxes); more cited targets (Romania's national 2030 commitments, if the owner wants them).
- **Site:** map questions (guided views that ask and point, never state a result); Explore's category filter in the link (only if the owner wants it).
- **Release (owner-led):** a host (`Documentation/Hosting.md`, `tools/host/check-host.sh`); the data bundle is on (ADR-0039;
  `data-2026-12-10T05-35-48Z` pinned); native-speaker review of the Romanian; scheduled `build --changed` and basemap refresh in
  the owner's CI; the IGSU flood package expires 2027-02-24 (builds warn from 2026-12-26).

## Not possible now (and why)

- Crime per UAT: no source publishes it (Research 08); county only. A Law 544/2001 request is the owner's to send.
- Webcams: no source passes ADR-0050's allow-list (Research 09); at most a link out.
- Aircraft, ANM warnings, transit GTFS-RT: need a key or a proxy (no CORS); wait for M2 (ADR-0053).
- Building age per UAT: census 2021 publishes it by county only.
- ANRE energy per UAT: no official file found; ANCOM coverage only inside consultation PDFs; Urban Atlas pages
  unreachable to tools (Research 10). Reading them in a browser is the owner's.
- Bucharest's general mayor 2024: no AEP file found. Locals 2008: no reachable source (roaep.ro answers with a
  reCAPTCHA, not bypassed; data.gov.ro has none; prezenta.roaep.ro starts in 2019).
- Senators' party at election: senat.ro publishes none (only the party now; matching AEP's lists would be new work).

## Owner decisions open (recommendation first)

| # | Decision | Options |
|---|---|---|
| O1 | Romanian review | A native speaker before release; "de" after 20+ decided then |
| O2 | A ratio inherits an input's flag | Opt-in per ratio (`CarriedFlags`, today) / always / never |
| O3 | OSM sums at county/country level | Flag as "lower bound", keep "none mapped" out of ranks / leave |
| O4 | Basemap/OSM leftovers (2026-12-02) | Clip margin, stops as tiles, ODbL line in Analytics CSVs, operator names |
| O8 | Production host | Any static host with Range/206, basemap beside it |
| O9 | New sources | ONRC aggregates: DPIA written and used in wave 24 (Research 13, assumed); NetCDF and CORINE tooling ADRs |
| O10 | M2 trigger 3 | Reword to "a source that cannot be reduced to aggregates at build time" (ADR-0053) / keep |
| O20 | Dark mode leftovers (wave 12) | Sequential ramps lifted in dark (today) / reversed; plain dark basemap `black` / `dark`; an expired flood package fails the build (today) / warns |
| O22 | UX waves 3–5 (2026-12-09, ADR-0079), **assumed** | Dataset page: Overview first, old `#indicator-` → Indicators tab / one scroll; category maps SVG at the largest non-tiled level / MapLibre; previews pointer-only after 350 ms / touch long-press; God's Eye keeps `/` and Ctrl+K for its box / the palette always; My places in `localStorage`, 12, build-day stamps (same-day changes missed) / finer stamps; `?vs=` any place of the same level, an unusable `vs` still shows the tab with a picker / no tab; inside maps on Explore's scale (country reference), heavy levels after "Show maps" / the place as reference; time on the Overview map loads the whole range on Play like Explore / lazily; phone: a compact strip with arrows, no select at any width / a bottom bar; morphs only on links whose text is the destination title / also breadcrumbs and Explore's place link. **Owner:** the Overview card heading opens the category page (the foot opens the tab) |
| O23 | UX waves 6–7 (2026-12-10, ADR-0080), **assumed** | Among all places: grey dots, the place ringed, its parent's places orange / the map's scale; coverage-gap places still drawn (map gives no gap ids). What changed: the cards' key values only / every eligible row; no recency window (a 1979 move can show) / the last N years. Swipe: two synced maps, default left period the earliest, image export off while comparing / both sides drawn. Breaks: flags and gaps on every series, not on the rank chart; a gap only for a period the dataset publishes / any the frequency expects. Find: no sensitive/categorical/modelled indicators; default level the finest (map after a 7.3 MB click) / counties; tenth = ⌈n/10⌉ with ties. Share: card without the place outline (a level's boundary file > 50 kB); light theme only |
| O24 | Top and bottom, saved views (2026-12-10, ADR-0080 amendment), **assumed** | Top and bottom: 5 + 5, under the map / beside it; moves since the period shown before / since the previous published period (needs a second year file); grey bars and arrows / rating colours. Saved views: Explore, Analytics, Find only / God's Eye too; ≤ 20 in `localStorage`; a shared link adds on a click, skipping addresses already saved / replaces the list |
| O26 | Richer hovers (2026-12-10, ADR-0080 amendment), **assumed** | Trend on Explore's map cards only / every map; no rank on chart cards (two axes) / a rank per axis; the table does not scroll to the pointed row / it scrolls; "No data" entries show no count (tiled boundaries) / a count from the level's entity list; the colour key's swatches off for sensitive data and on 3D / on |
| O25 | Pick out places (2026-12-10, ADR-0080 amendment), **assumed** | 2D only / 3D too; presets above/below the trend and highest fifth on X/Y / also lowest fifths; medians picked vs all / means; names capped at 24 / all; selection not in the address / `sel=`; off for sensitive / only the ≥ 2 SD places |
| O21 | UX wave 2 (2026-12-06), **assumed** | Category icons as a UI map by catalog category id (today) / an `icon` on catalog categories; "Recently changed" dot for 30 days (today) / another window; rank step arrows grey (today) / coloured by cited direction; 3D quarter turn once per app load (today) / per visit; per-level entity counts in the catalog for real coverage bars on dataset cards (not built) |
| O19 | Waves 15–16 questions, **taken at the recommendation, marked "assumed"** | POIM per county; one description file per dataset; no country values on county/UAT pages; no comparison words on sensitive values; `checks.json` on scroll; RO-ADAPT `txge35`, `hwd`, 1971–2000 reference, 2 decimals; misplaced rail stations flagged; SEAP 2026 after Q4; indictment and programme-money notes; person-named parties by abbreviation; USGS live only, no proxy, no webcam layer; scheduled trains from timetables; elections 2012/2019, voters by age and sex (counts and shares, one dataset per election type); minority deputies and the Senate. The owner may overturn any |
| ADRs | Proposed, waiting for acceptance | 0046–0049 (wave 15, implemented), 0050–0053 (wave 16, implemented), 0054–0055 (wave 17, implemented), 0056 (UX wave, implemented), 0057 (wave 18, implemented), 0058 (wave 19, implemented), 0065–0066 (wave 20, implemented), 0068–0069 (wave 20, nothing built), 0071–0076 (waves 22, A, B, C, 23, implemented), 0077 (wave 24, implemented) |
| Wave 20 | Assumed in the wave (2026-12-06/07; owner: "go with your recommendations") | Contract v4 amended before release (examples per language, no catalog `featured`; ADR-0065) / a v5; live id `ro-usgs-earthquakes` with the old id kept; Wikidata register from the pack / builder moved to `Countries/RO`; Core seams, allow-lists empty; RAN under CC BY-SA 4.0 (the records' statement) / OGL-ROU-1.0 (the package's); RAN's 110 points in another county than their record kept with a note / dropped; local budgets 2015–2023 from dpfbl.mdrap.ro with "licence not stated" (O16); budget totals that break the identity (Buzău communes 2018–2019 expenditure 0) published as printed and reported / left out; VMG yearly = 12-month mean and yearly sum, full years only (2020–2023) / December or partial years; VMG without a sensitivity (no social-assistance value in the contract) / a contract change; CNAIR roads as an overlay only / also km per UAT; Gaps: ranked indicators only, unweighted, fifths by mean / weighted; matrix cells from n ≥ 10 / 30; twins basis (counties: + employees per 1,000, agriculture share, start 2012; municipalities: + floor area per inhabitant, start 2014, no employees per 1,000), 5 twins, tolerance 1 year, municipal file loaded on view / split per county; NetCDF and CORINE as ADRs only; ONRC left out |
| Wave 21 | Assumed in the wave (2026-12-07; owner: "do wave 21") | Turnout over 100 % published as AEP gives it with a warning per dataset and a catalog note / capped / dropped / info; code builders declare checks (`IDeclaresChecks`) / a bespoke AEP issue; `checks` for `gtfs-static` and `points` (points: range only) / none; `LevelSums` takes the totals' source from the caller / unchanged; Wikidata without a register skips with an info issue / fails; Gaps examples as an optional `gaps` member within v4 (ADR-0070) / contract v5; Gaps unweighted / weighted; ADR-0068 spike then `ro-climate-uat` in full / report only; CORINE: one retry, else a dated line |
| Wave 22 | Assumed in the wave (2026-12-07; owner: "do wave 22") | Compute caches keyed by `AnalysisVersion` + own files + used packages with golden tests / narrower folders; `build --keep` with `pack.sh` refusing it / none; comment-insensitive code hashes (whole lines) / a tokenizer; no reachability hashing yet; e2e default = smoke + affected (data via `changelog.json` and a data stamp), `--full` before release / always full; exhaustive loops to unit tests, axe scoped per spec part (whole page still in two specs); `dist` write lock; pipeline and e2e exclusive in `run-locked.sh`; climate 2023 series break / note only; parent names in check issues; turnout law note as "what the law allows" / none; wastewater `secondary` note / a check; Gaps weighting for rates only, off by default / all indicators; ADR-0070 accepted |
| Wave A | Assumed in the wave (2026-12-07; owner: "do wave A, don't do e2e tests") | View summary on wide screens only, foldable, remembered per tab / always / off by default; it fetches `bounds-<level>.json` (143 kB) to count tiled municipalities / "not counted"; overlay groups = catalog categories / fixed groups; nearby radii 5–100 km everywhere / feature cards only; command words in the build's language, no language model; "Data built" from `catalog.generatedAt`; coordinates select the place drawn there, never the nearest; no on-screen command button on narrow screens / one; no e2e and no browser check this wave (run `./build-test.sh` or `--full` before a release); Romanian wording ("în zona vizibilă", "dale de hartă", command words) for the native review (O1) |
| Wave B | Assumed in the wave (2026-12-07; owner: "B, then C", smooth follow, skip e2e, all 28 feeds) | **Owner (2026-12-08): interpolate the metro**: blank station times interpolated between timed ones (2,620 metro trips drawn; 185 M4 trips with impossible timed ends left out and reported); frequency-based trips left out (56; today) / expanded at the headway; vehicles coloured by mode (today) / the feeds' route colours; timeline offsets fixed to today's panel widths; the Events tab lists live and dated overlay events in view plus the latest 10 data updates; a live event frames its point (no card); following stops on a drag or zoom away; e2e locators moved to the bar but not run; Romanian wording for the native review (O1) |
| Wave C | Assumed in the wave (2026-12-08; chained after B, skip e2e) | **Owner (2026-12-08):** OSM pharmacies, fuel/charging and hospitals stay out of the search index; area totals for any indicator with aggregation `sum` over places wholly inside stay. **Owner (2026-12-08):** EMSC as a separate live layer (built); the other live sources skipped for now. Own click-to-draw (no terra-draw); great-circle distances (R 6371.0088 km); pins capped at 20, unknown link pins dropped silently; the watch list shows a hint when empty; the command box's "go" does not use the feature index yet; questions' Romanian words for the native review (O1) |
| Wave 24 | Assumed in the wave (2026-12-09; owner: business sector, "run W after merging, skip e2e", "run H too") | Counts and sums only, no small-count threshold / a threshold of 3; closures from ONRC snapshot differences (ANAF has none) by registration code / by CUI (moves between counties merged); today's seat for every year / skip years before the snapshot; current year left out of flows until complete; main activity = MF statement's CAEN (Rev.2 sections; 2025 left out) / ONRC authorised activities; every MF line published, negatives allowed; no direction, ranked; category `economy`; link family `firms` (counts and densities; productivity, loss share, median age, sole traders' share, closures per 100 firms and Eurostat rates stay out); MF filers as A in the MF-vs-INS check |
| Wave 16 | Assumed in the wave | National-minority deputies as `Minorități naționale` (no place); senators with party now only; all 21 ends of suspect rail stretches flagged; the train clock not in the URL (wave 17 C); voters by age kept as counts and shares; the live layer's "failed" rule as N read ADR-0050 |
| Audit fixes | Assumed in the wave (2026-12-05) | Timetable `Zile` bit 7 ("also on holidays"?, undocumented) left unread and reported as info `timetables.holiday-bit` (R 4416, 7035, 7036) / read it (fixes 4416 only); a truncated yearly file not caught by the keep check (atomic writes + `PublishedData` test) / hash every part per build (~1.3 s); polygons released under memory pressure / at a fixed point after the overlays |
| Wave 17 | Assumed in the wave (2026-12-05) | City GTFS: TPBI's site terms claim IP over site content but name no feed licence: "licence not stated" (O16), counts only / write to TPBI; an expired feed is left out with a warning (its UATs lose values) / the dataset goes stale; "higher is better" on departures and stops per 1,000 / none on stops; declared checks as warnings, 5 datasets published → partial on real source defects / "info" to keep status; GDP and GVA not checked to the country (Extra-Regio); local-budget 2008 capital shares over 100 % only reported / left out at the source; senators' party = last session's, none when that is empty (3–20 per legislature) / an earlier session's; mayor-party raw category codes reshuffle when a year is added (labels and named colours stable) / fixed codes; "nearby" on place pages loads all 11 point overlays (1.65 MB gzip) on one button / a checkbox per layer; nearby distance to the bounding box, not the boundary |
| Wave 18 | Assumed in the wave (2026-12-05) | A cited target replaces the national value on its map (national value kept in words) / target only as a legend line; amber before `inForceFrom`; EU-wide targets at every level, "shown for comparison" / country only; "Points nearby" a checkbox per layer (overturns wave 17's one button); concepts replace the environment lists; default population resident before domicile (counties now Eurostat's resident population; municipalities the census in 2021; regions gain per inhabitant) / domicile first (one line) |
| Wave 18 open | Owner's call | Scope the TEMPO tables' nuts3 coverage / repeated-period checks to indicators every county has (now partial; the agent's attempt was refused by the permission check, so left strict) / keep strict; ART112A: write 0 for unlisted localities where the county total proves it (builder rule, today) / never for sparse matrices; load `checks.json` on idle (28 kB) so File > Print includes "Two sources" / only near the viewport (today); green space vs 26 m²/inhabitant (OUG 114/2007; rejected: INS's green space includes cemeteries and woods); R&D 3 % applied to regions (almost all red) / drop it |
| Wave 19 | Assumed in the wave (2026-12-06) | Groups and Links found are tabs of their own / gallery sections; links: different categories only, same-measure families declared by the pack (`age-structure` incl. voters-by-age shares and pensioners, `farmland`, `jobs-and-revenue`), \|ρ\| ≥ 0.5, n ≥ 30, 25 per category pair, 4 per indicator, 300 per level; controls `size` = population density, `wealth` = GDP (counties) / own revenue (UATs) per inhabitant; a population or area denominator is not a shared ratio input; counties have no within check (parent = country) / use development regions; Groups: size fifths over the places shown, only categories fold into "Other" (< 5 places), boxes compared with the largest group's; residual map classes ±0.5/1/2 SD, sensitive rule when either axis is sensitive, within chip when \|r\| ≥ 0.1 and ≥ 2 parents of ≥ 8 places. Decided by the owner: identity × justice never combined; ask-and-point; verdict "holds" = same sign, \|partial ρ\| ≥ 0.3 and ≥ half of \|ρ\|; Romanian „Întrebări dificile” |
| Live | USGS events taken from other agencies' catalogues | Shown live, not stored, not filtered (today) / filter to USGS's own network |
| Licence | NASA's licence page answers 403 to tools | The owner reads it in a browser (Research 07's quote in use) |

Decided rules the work follows are in `ai_docs/handoff.md` ("Owner rules").

## Risks

| Id | Risk | Mitigation |
|---|---|---|
| R-01 | TEMPO's API is undocumented; its pivot can hang or answer empty | Shape checks, retries, raw cache, fail loudly; rebuild when INS answers |
| R-02 | data.gov.ro publishers change layouts | Header detection, range checks, per-dataset failure |
| R-05 | Administrative changes break series | Former ids kept (ADR-0023); geography versioning in M2 |
| R-06 | Basemap availability | Self-hosted extract, OpenFreeMap fallback, boundaries only last |
| R-07 | Artifacts outgrow the browser budget | Per-year files, place files, e2e budgets; an API at the trigger |
| R-08 | ONRC holds personal data | Aggregates and company columns only, DPIA first |
| R-11 | Aggregated sources mix licences (USGS ComCat) | Yearly overlay: only `net = us`; live: shown, not stored |
| R-12 | Generated data in git (1.7 GB) | Data bundle outside git (ADR-0039, accepted 2026-12-05; the owner's release and git steps) |
| R-13 | A source package expires (IGSU floods 2027-02-24) | Raw cache rebuilds it; stale status; build warns first |
| R-14 | Spec files grow into a home-made language | Only existing builder kinds; strict loader and schema |
| R-15 | A source redirects https to http | Same-host retry over https only; otherwise fail loudly |
