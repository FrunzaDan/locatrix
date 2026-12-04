# Roadmap

Rewritten 2026-12-03 after wave 6. What is built: [history.md](history.md). Current state and known issues:
`ai_docs/status.md`. Per-wave agent plans: `agent-plan-*.md`.

Sizes: **S** one agent, a few files; **M** one agent, a full task with tests and a data rebuild; **L** a wave of
several agents or a new ADR with a migration.

## Where we are

Milestone 1 is done and went well past its scope. The plan was 4 datasets on counties. We now have 59 datasets
(442 indicators), 8 map overlays and 25 cited sources, at UAT level with tiles. There is a 3D correlation tab,
English and Romanian builds and WCAG-checked maps. The static, pipeline-first design (ADR-0001) has held: the
pipeline streams sources of 300+ MB and splits large datasets per year, and no backend has been needed yet.

What limits us now is not features:

1. **Adding data cost C# every time.** Fixed for the known kinds in wave 8 (2026-12-04): a TEMPO, Eurostat regional
   or ratio dataset is now one JSON spec file (ADR-0031). Bespoke sources (budgets, exams, census .xls, floods, grid)
   still need a C# builder, and declared checks (B2) and concepts (B4) are still open.
2. **The site shows data more than it explains it.** Only 14 of 442 indicators say whether higher is better. A
   place has no page of its own. A dossier loads 44–105 MB to show one place. There is no way to play through
   time, see where a value sits in the spread, or take away a picture.
3. **Nothing is released.** There is no host. 314 MB of generated data sits in git. The Romanian has not been
   reviewed by a native speaker.

## Milestones

| Milestone | Goal | State |
|---|---|---|
| **M1** Static data platform | Real Romanian data end to end; every number cited | **Done** (2026-12-03) |
| **M1.5** Public static release | Modular data, place pages, release readiness (workstreams A–E below) | **Next** |
| **M2** Platform backend | ASP.NET Core API + PostgreSQL/PostGIS, jobs, geography versioning, auth | When a trigger below is scheduled |
| **M3** Private data and advanced analytics | Uploads, spatial joins, catchments, composite indices, second country | Later |

**M2 scope, updated:** UAT boundaries, PMTiles, census and TEMPO series, shareable links and Excel-sized exports
were planned for M2 and are already done in M1. What is left for M2: the API (OpenAPI + Scalar, health checks),
PostgreSQL/PostGIS schemas per module, ingestion as a hosted service with a job table and an interactive Data
operations page, geography versioning (SIRUTA editions, `GeoChange` events, harmonised series, R-05), ONRC
aggregates, auth (OIDC) with organisations and saved views.

**M2 triggers** (`Research/04-backend-assessment.md`): trigger 3 ("a source over ~50 MB") is out of date. The
static pipeline already reads files of 320 MB (exams), 358 MB (air quality) and 335 MB (OSM). Proposed wording:
"a source that cannot be reduced to published aggregates at build time". The other triggers still hold: auth,
uploads, spatial queries at run time, over ~10 MB per view, admin-triggered imports. Owner decision O10.

## Workstream A: finish what is open (S–M) — done 2026-12-04 (waves 7 and 10), except the row marked open

| Item | Size | Notes |
|---|---|---|
| ✅ K2: Explore's period and selected place in the URL; ADR-0024 amendment for "Map keys" and `?` | S | Wave B, plan 03d |
| ✅ Q2: credits (sources, licences, disclaimer) inside published overlay and observation files | M | Wave B; after ADR-0029's `Publishing/` changes |
| ✅ C: correlation log axes, lag control (r per k years), % change between two periods (browser-computed, marked; ADR first), bubble size by population | M | Wave B; % change approved by the owner |
| ✅ Correlation at levels without boundaries | S | Status task 4 (old) |
| ✅ "1 județe" (`catalog.levelCount()`), `formatOverlayDate` through `utils/format.ts` | S | Small UI bugs |
| ✅ Per-value flag for the dwelling-stock 2020/2021 break (`seriesBreak`, as GDP) | S | Today only in the notes |
| ✅ Pipeline ratios with examples: education spend per pupil, capital and EU-project shares of budgets, transfers per capita, UAT area and density per km², health spend per capita | M | Done; 3 examples added |
| ✅ God's Eye `feature-table` count as an ICU plural ("1 point"; "de" after 20+ as the other messages, O1 later) | S | Wave 10 (Q) |
| ✅ Credits in boundary GeoJSON, `*.pmtiles` metadata, `entities.json`; e2e check of the `/en/` JSON download | S | Wave 10 (Q); ADR-0025 amendment |
| Open: Explore category filter and drill tab in the link | S | From K2; owner says if wanted |

## Workstream B: make the data modular (L) — B1, B3, B5, B6, B7 done 2026-12-04 (wave 8); B2, B4 open

Goal: a new dataset of a known kind is **one file plus a hand check**, with no C# change. Only new kinds of
source need code.

1. ✅ **Dataset spec files (ADR-0031, done: 10 TEMPO, 2 Eurostat, 25 ratio specs; other kinds stay C# until needed).** The C# spec records that already exist (`TempoLocalitySpec`,
   `RatioDatasetSpec`/`RatioDefinition`, `LocalBudgetBuilder.Specs`, the Eurostat regional factories, `CountySeries`
   specs) move into JSON files: `Specs/<country>/<category>/<dataset-id>.json`. Each file has a `kind`
   (`tempo-locality`, `eurostat-regional`, `ratio`, `ckan-county-series`, `osm-count`, `polygon-share`,
   `points-per-uat`) that names a generic builder. The Romanian texts sit in the same file, next to the English
   (the `catalog-texts` step reads them). A JSON Schema validates every spec when the build starts. Builders are
   registered from the files, so the hand-written DI list goes away for them. Bespoke parsers stay in C#: budgets,
   exams, air quality, census .xls, floods, grid. JSON rather than YAML, because System.Text.Json is built in and
   needs no new dependency.
   *Acceptance:* the existing TEMPO, ratio and Eurostat datasets move to spec files and a full rebuild publishes
   byte-identical content (same version hashes).
2. **One ingestion chain with declared checks.** Source adapter → tidy rows `(geoKey, keyKind, period, indicator,
   value, flag)`, where `keyKind` is SIRUTA, NUTS code, county name, coordinate or polygon → `GeoMatcher` →
   aggregation to the levels above → checks → `DatasetDraft`. The checks are declared per spec: sums equal the
   source's total, value ranges, expected coverage, and no repeated period (as in `RejectRepeatedCountyRates`).
   Today each builder writes its own matching and total checks, and only `CountySeries` shares them. Issue codes
   would be the same for every dataset.
3. ✅ **Country pack (ADR-0032, done).** `Countries/RO/` holds the geography loader, aliases, `RomaniaCatalogContent`,
   `RomaniaCountryInfo`, the specs and the translations, behind an `ICountryPack` interface. The pipeline loops over
   the packs. This fixes the hard-coded country (known issue) and is the groundwork for a second country (M3).
4. **Indicator concepts.** Indicators get stable concept keys (`population.domicile`, `population.resident`,
   `area.km2`) and optional cited reference values (an EU limit, a national target), each with its source. Ratios and
   the UI then refer to concepts, not `dataset/indicator` pairs. This enables a per-capita toggle (D4) and gives
   more indicators a cited direction.
5. ✅ **Artifact schema (ADR-0033, done; `.pmtiles` not covered).** A JSON Schema for the published contract (catalog, observations, manifest, overlay
   properties). The .NET and web tests both validate the published files against it. TS interfaces are generated
   from it, so `Locatrix.Domain` and `interfaces/*` stop being kept in sync by hand.
6. ✅ **Dependency-aware, freshness-aware builds (ADR-0034, done; the UI part is D8).** Specs declare their inputs. `--only x --with-dependents` rebuilds
   the ratios that use x. Boundaries and their tiles are rebuilt only when the geography hash changes (saves the
   +8 s on every run). `build --changed` compares each source's own "last modified" (CKAN `metadata_modified`,
   Eurostat `updated`, the TEMPO matrix date) with the cache and rebuilds only what changed. The catalog records
   "last checked / last changed" per dataset; the UI shows it (D8).
7. ✅ **Streaming `RawStore` (ADR-0034, done: it already streamed; now an idle timeout and `RawFile.OpenRead()`).** Downloads go to disk, not memory. Needed for the full IGSU risk-zone zip and for ONRC.

## Workstream C: more data (M per batch) — C1–C5 done 2026-12-04 (wave 9); C6, C7 and old budgets open

Owner rule: take every year and column of public data. Verification state is noted for each item; nothing goes in
until its licence, columns and geography have been checked and recorded in `Research/01-data-sources.md`.

| Batch | Data | Level | State | Kind |
|---|---|---|---|---|
| C1 | **POP107D age groups and sex** per UAT, 1992–2026 (only TOTAL used today) → age shares every year, not only 2021 | UAT | Dimensions `VARSTE`, `SEXE` seen in the builder; licence as TEMPO | `tempo-locality` |
| C1 | TEMPO utilities: drinking water supplied (GOS108A), gas network (GOS116A), heat distributed (GOS109A), streets (GOS104A/105A), green space (GOS103A) | UAT | Titles from the catalogue; metadata not checked | `tempo-locality` |
| C1 | TEMPO internal migration by locality, employees by county, other "judete si localitati" matrices | UAT / county | Codes to find | `tempo-locality` |
| C2 | Census 2021 tables 5.29 (active population) and 1.06 (birthplace) | UAT | Listed in 01 §8; not opened | census builder |
| C2 | Eurostat NUTS 3: GVA by sector, employment, population change, density, population structure (table codes to verify) | county | Same API as GDP | `eurostat-regional` |
| C3 | **NUTS 2 level** (8 development regions): boundaries from HDX adm1 (CC BY-IGO, verified in 01 §4) → Eurostat regional tables that exist only at NUTS 2 (life expectancy, educational attainment, poverty risk, R&D; codes to verify) | region | The app is level-agnostic; new level in the catalog | geography + `eurostat-regional` |
| C4 | OSM: hospitals, clinics, schools, supermarkets, fuel and EV charging (ODbL, ADR-0018) | points + per UAT | PBF reader exists | `osm-count` |
| C4 | **Distance to the nearest hospital or pharmacy** per UAT: population-weighted straight-line distance from the 1 km grid cells (stated as straight-line, not travel time; ODbL) | UAT | Grid and OSM both built | new derived kind |
| C5 | ANMCS hospital accreditation (county, category); CNAS contracted providers; INSP beds | county / UAT | ANMCS verified (05 §4); others not opened | `ckan-county-series` |
| C6 | Climate per UAT from ANM's daily grids (CC BY 4.0, verified): normals, heat days, frost days, precipitation | UAT | Needs a NetCDF reader (ADR) | new source kind |
| C6 | CORINE land cover shares per UAT (CLMS, commercial use allowed, verified) | UAT | Raster/vector tooling decision (ADR-0002) | `polygon-share` |
| C7 | ONRC companies by CAEN section per UAT/county, company columns only, never representatives | UAT / county | CC BY 4.0 verified; DPIA (R-08) and owner decision; needs B7 | new source kind |
| C7 | AEP election **turnout** per UAT (CC BY 4.0) | UAT | Owner decision: turnout only, no party maps | new source kind |
| — | Local budgets 2015–2023: search the publishers' own sites (no requests to publishers) | UAT | Not on data.gov.ro | budgets |

Every per-UAT count also gets its per-capita ratio as a spec file. That is cheap after B1.

## Workstream D: a more interactive, more informative site (M–L)

| Item | Size | What it gives |
|---|---|---|
| ✅ **D1 Place pages** `/places/<id>` + **global search** in the shell (places and datasets); wave 10 | L | A shareable profile per county and UAT: headline values by category, rank and percentile, sparklines, where the place stands out (top/bottom decile vs the country), neighbours, overlays inside (stations, protected and flood share), data gaps listed. Reuses `place-dossier` and `utils/place-profile` |
| ✅ **D2 Place artifacts** `places/<CC>/<level>/<id>.json` from the pipeline (ADR-0037; 449 MB, committed); wave 10 | M | Every indicator's series and ranks for one place in one small file. Replaces the 44–105 MB dossier load and feeds D1 and the time series. Optional contract field, ADR-0009 amendment |
| ✅ D3 Where a value sits (strip in the legend and Explore panel; band rank from the place files); wave 10 | M | A distribution strip in the legend and dossier (this place among all), percentile, rank among places of a similar size (population bands), so a commune isn't ranked against Bucharest |
| D4 Per-capita / per-km² toggle for counts | M | **Done (wave 11, 2026-12-04).** Computed in the browser for `aggregation: sum` indicators and marked as computed (O6 decided; ADR-0030 amendment; B4 not needed first). Wave 11, plan 04f |
| D5 Time | M | **Done (wave 11, 2026-12-04).** Play through the periods on Explore and God's Eye; a "change between two periods" map, sharing C's % change logic |
| D6 Map questions | S | Guided views for Explore and God's Eye, like the correlation examples: they ask and point, and never state a result |
| D7 Take it away | M | **Done (wave 11, 2026-12-04).** PNG of a map or chart (MapLibre canvas, ECharts `getDataURL`) with the credits drawn in; a print-friendly place report; an embed route without the app's chrome |
| ✅ D8 Freshness and "what's new" (`changelog.json`, ADR-0034 amendment); wave 10 | S–M | "Last changed / last checked" per dataset (B6); a changelog of version changes taken from the build report |
| ✅ D9 About and methodology page (`/about`); wave 10 | S | How values are made, colour rules, flags, privacy suppression, licence per source (all from the catalog) |
| D10 Dashboard rework | M | **Done (wave 11, 2026-12-04).** Category tiles, coverage, newest and changed datasets, biggest movers (computed, marked) |
| D11 Nearby | S–M | From a clicked place, the overlay points within a radius, worked out in the browser on the loaded GeoJSON |
| D12 Dark mode | M | **Done (wave 12, 2026-12-04; ADR-0040).** System + a System/Light/Dark switch; dark palette ≥ 3:1, drawn through `themedColor`; basemap dark flavors; print light |
| D13 More directions | S per indicator | Cited references (EU 2030 targets, WHO guidelines) so more indicators can say better or worse. Never without a citation |

## Workstream E: release readiness (owner-led parts marked)

- **Host** (owner): must answer Range requests with 206, serve `/en/` and `/ro/` plus the root page, gzip/brotli,
  long cache lifetimes for versioned files, basemap next to the app. Framing (decided 2026-12-04): `/en/embed/*` and
  `/ro/embed/*` may be framed by any site (`Content-Security-Policy: frame-ancestors *`, no `X-Frame-Options`); every
  other page sends `frame-ancestors 'self'`. Then one e2e run against it. **Prepared (wave 12):** `tools/host/check-host.sh`
  checks every rule; nginx, Caddy and `_headers` samples in `Documentation/Hosting.md` (only `_headers` run, locally);
  `E2E_BASE_URL` runs the suite against a host.
- **Generated data out of git** (owner, O7): publish each build's `public/data` as a versioned bundle (release
  asset or object storage). The app reads it from `APP_CONFIG.dataBaseUrl`; git keeps the code and a small fixture.
  Ends the repo growth. **Tooling ready (wave 12, ADR-0039 proposed):** `tools/data/pack.sh` / `fetch.sh` /
  `refresh.sh`; the owner chose to keep the data in git for now (2026-12-04).
- Native-speaker review of the Romanian, including "de" after 20+.
- Performance: **budget in e2e done (wave 12):** `e2e/performance.spec.ts` per page; echarts-gl only on the 3D tab.
  Next: the full `catalog.json` (1.8 MB, 271 kB gzip) loads on every page — split it (index + per-dataset detail).
- Scheduled refresh (owner's CI): weekly basemap, `build --changed` (B6).
- IGSU flood package: valid until 2027-02-24. Since wave 12 every build checks it, kept steps too: a warning from 60
  days before (2026-12-26), an error after. If it disappears, the cached raw file rebuilds the data and the dataset
  shows as stale.

## Workstream F: M2 backend (when triggered)

Unchanged in substance; scope above. The modular-monolith split follows workstream B: one module per source
kind and category, PostgreSQL schemas per module.

## Recommended sequence

| Wave | Content | Why now |
|---|---|---|
| 7 ✅ | Workstream A (wave B of plan 03d + small items), done 2026-12-04 | Already planned; small |
| 8 ✅ | B1 spec files, B3 country pack, B5 schema, B6 dependents, B7 streaming; done 2026-12-04 | Each later dataset becomes a file. Acceptance: byte-identical rebuild |
| 9 ✅ | C1–C5 on spec files (age/sex, utilities, NUTS 3 extras, NUTS 2 level, OSM layers + distance, health lists) | Biggest data gain for the least code once B lands |
| 10 ✅ | D2 place files, D1 place pages + search, D3, D9; also D8 and small A items; done 2026-12-04 (plan 04d) | The largest UX gain; fixes the heavy dossier (174 MB → 167 KB for a UAT) |
| 11a ✅ | Faster development (plan 04e, done 2026-12-04; ADR-0038): flood-analysis cache, incremental place files, wave tooling in the repo, docs diet, quick checks | Measured: full build 18 min (11 of it flood), +75 s per `--only`, 19-min lock waits, usage-limit stops |
| 11 | D5 time, D4 per-capita, D7 exports, D10 dashboard, report sidecar (plan 04f; **done** 2026-12-04, tenth session) | Builds on D2; B4 not needed (the catalog's `aggregation`) |
| 12 | Workstream E prep + D12 (plan 04g; **done** 2026-12-04): data bundle tooling, host checker and samples, e2e budgets, dark mode, validity check, God's Eye/Explore leftovers | Owner choices (host, moving the data) can start any time |
| 13 ✅ | No new data (plan 04h, **done** 2026-12-04, eleventh session; ADRs 0041–0044): 16 correlation templates, 8 derived datasets (signed sums), `uat` on every point overlay + place link, two-source checks as findings, 5 God's Eye scenes, catalog `kind` + difference view, catalog split (Romanian 56.7 % vs the 55 % target: owner) | Research 07 (`Documentation/Research/07-candidate-sources/README.md` → "Suggested waves") |
| 14 | Cheap new data: TEMPO matrices, ANCPI cadastre per UAT, teachers, EV chargers, places of worship, Wikidata monuments, ANAR rivers, FIRMS fires + earthquakes per UAT, rail stations | Builders/licences exist or are verified (Research 07) |
| 15 | New kinds: RO-ADAPT projections, public money (procurement, EU projects, Saligny), APIA land, elections/turnout, new categories | Each needs its ADR (Research 07 "ADRs") and owner answers |
| 16 | Live: USGS earthquakes browser-direct (G1), webcam discovery design, proxy decision (M2) | Owner: commercial or not, live at all |
| research | C6 NetCDF climate, C6 CORINE, C7 ONRC (DPIA), C7 turnout, budgets 2015–2023; the owner's candidate list (`Documentation/Research/07-…`: schools via plusedu.ro / ministry files, Ministry of Health units, roads, air quality, …) | Each needs a decision or an ADR first; check every link still works first |

## Re-plan (2026-12-04, after Research 07)

Fourteen research agents mapped the owner's candidate sources, more Romanian data, live data, correlations, and design
for God's Eye and the rest of the app (`Documentation/Research/07-candidate-sources/`, README first). Workstreams C
and D continue in waves 13–16 above; new for planning:
- **Workstream G (new data from Research 07):** the ranked list in its README ("What the research found" §1–2). Each
  source still needs its licence quote checked by the wave agent, per CLAUDE.md.
- **Workstream H (live data, owner-gated):** see Research 07 §3. Only USGS earthquakes work in the browser without a
  proxy; everything else waits for M2 or the owner's "commercial / live" answers.
- **Workstream I (integration design):** God's Eye scenes, layer kinds, History and Now (`gods-eye-design.md`);
  categories, the difference view, place-page sections, two-source checks (`app-design.md`). Ten ADRs are listed in the
  README; write each before its wave.
- **Politics and integrity:** aggregates per place only, MPs' official records per county (`spending-politics.md`,
  `parliament.md`); the owner decides what is shown (README "Owner decisions").

## Owner decisions

| # | Decision | Options (recommendation first) |
|---|---|---|
| O1 | Romanian review | Native speaker before release; decide "de" after 20+ then |
| O2 | Ratio inherits an input's flag | Opt-in per ratio (`CarriedFlags`, today) / always / never |
| O3 | OSM sums at county/country level | Flag as "lower bound" and keep "none mapped" out of ranks / leave as is |
| O4 | Basemap/OSM leftovers (2026-12-02) | Clip margin, stops as tiles, ODbL line in Analytics CSVs, operator names |
| O5 ✅ | Dataset spec files (new ADR) — **decided 2026-12-04: yes** | JSON specs for TEMPO, ratio, Eurostat, county-series kinds / keep C# factories |
| O6 ✅ | Browser-computed per-capita and "places like this one" — **decided 2026-12-04: allowed, marked as computed (ADR-0030 amendment)** | Allowed and marked as computed (as % change) / pipeline only |
| O7 ✅ | Generated data in git — **decided 2026-12-04: bundle outside git; wave 12: keep in git for now** (tooling and ADR-0039 ready) | Versioned bundle outside git / keep committing |
| O8 | Production host | Any static host with Range/206; basemap beside it |
| O9 | New sources | ONRC aggregates after a DPIA; election turnout only; NetCDF and CORINE tooling ADRs |
| O11 ✅ | Wave 11 follow-ups — **decided 2026-12-04** | `build-inputs.json` ships in `dist/`; per inhabitant uses the level's population year and, for a place without it, the place's latest earlier one; the played legend says its average covers every year played; category tiles link to the dataset list (`?category=`); monthly and quarterly movers compare with a year earlier; only `/embed/*` may be framed |
| O12 ✅ | Commercial use — **decided 2026-12-04: non-commercial for now** (may change; the owner will say) | Non-commercial-only sources allowed with their terms recorded (OpenSky, adsb.fi, Open-Meteo API); cdep.ro is public data (owner), reusable with credit, commercially too; no personal details of MPs |
| O13 ✅ | Integrity and crime counts — **decided 2026-12-04: per UAT and per county** | Counts only, stages never mixed, no party overlay; no suppression of tiny counts (owner) |
| O14 ✅ | Elections and census identity — **decided 2026-12-04** | Turnout per UAT, mayor's party per UAT (party only), census ethnicity/language/religion as full bars; neutral colours, no ranks |
| O15 ✅ | Live data — **decided 2026-12-04** | USGS earthquakes browser-direct only; the rest waits for an M2 proxy; no key in the browser |
| O16 ✅ | Research 07 leftovers — **decided 2026-12-04** | Blank-licence sources used with the gap recorded; new categories with aliases; RO-ADAPT projections shown as modelled; "God's Eye" kept while non-commercial |
| O10 | M2 trigger 3 | Reword to "a source that cannot be reduced to aggregates at build time" / keep |

## Risks and technical unknowns

| Id | Risk | Impact | Mitigation / state |
|---|---|---|---|
| R-01 | TEMPO API is undocumented and may change; its pivot can hang or answer empty | INS datasets go stale | Shape checks, retries on 5xx, cached raw files, failing loudly; spec files (B1) make a matrix change one edit |
| R-02 | data.gov.ro publishers change layouts | Silent misparse | Header-keyword detection, range checks, per-dataset failure; declared checks (B2) |
| R-03 | INS reuse terms | Legal | **Closed** 2026-12-03 (owner: INS data is public data). A written INS reply is filed in `Research/06` if it arrives |
| R-04 | GISCO boundaries are non-commercial | Legal | Not used in production (ADR-0004); the GISCO census grid is CC BY 4.0 and is used |
| R-05 | Administrative changes break time series | Wrong comparisons | Former ids kept (ADR-0023); full geography versioning in M2 |
| R-06 | Basemap availability | Missing basemap | Self-hosted Protomaps extract (ADR-0019), OpenFreeMap fallback, boundaries-only last |
| R-07 | Client-side artifacts outgrow the budget | Slow UX | Per-year files, manifests with `coverage`/`earlier`; next: place artifacts (D2); API at the trigger |
| R-08 | ONRC holds personal data | GDPR | Aggregates only, company columns only, DPIA before ingestion |
| R-09 | UI library licensing | Legal, upgrade cost | Material + CDK (ADR-0010); licence check for every dependency |
| R-10 | Stereo 70 → WGS84 accuracy | Misaligned boundaries | Fine at admin scale; ANCPI parameters for parcel data |
| R-11 | Aggregated sources mix licences (USGS ComCat) | Share-alike | Only `net = us`; the rest listed in the build report |
| R-12 | Generated data in git (314 MB, binary tiles) | Slow clones, history growth | Data bundle outside git (workstream E, O7) |
| R-13 | A source package expires or is removed (IGSU floods: 2027-02-24) | Dataset disappears | Raw cache rebuilds it; stale status; check before the date |
| R-14 | Spec files turn into a home-made language | Hidden logic, hard to test | Only kinds whose builders exist today; bespoke parsers stay C#; strict loader + schema; wave 8 rebuild byte-identical |
| R-15 | A source redirects https to plain http (Geofabrik since 2026-12) | Download refused, overlay goes stale | `HttpsUpgradeRedirectHandler`: same-host redirects retried over https, never plain http; anything else fails loudly |
