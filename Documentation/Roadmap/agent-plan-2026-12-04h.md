# Agent plan, 2026-12-04 (wave 13: no new data)

Research 07 (`Documentation/Research/07-candidate-sources/README.md`, "Suggested waves" 1) and the roadmap's
"Re-plan": workstream I (integration design) and the "no new data" half of workstream G. Protocol, scripts, ports and
report format: `ai_docs/agent-waves.md`. Status: **planned** 2026-12-04 (eleventh session). Waves 14–16 are sketched at
the end so the whole path is visible; each gets its own plan file before it starts.

## What we have today (measured 2026-12-04)

- Catalog: 124 datasets, 998 indicators (163 with a direction), 11 overlays, 29 sources, 11 flat categories.
  `catalog.json` is 1.8 MB as written, 1,438,160 B minified, 272,188 B gzip, and loads on every page. Minified parts:
  `texts` (Romanian only) 642,439 B; dataset `provenance` 294,331 B (`notes` 159,681, `sourceUrls` 116,554);
  indicator `description` 132,418 B; overlays 39,961 B. The dashboard's first load is 4.0 MB of data (518 KB gzip,
  `e2e/performance-budget.json`).
- Indicators have no kind: `IndicatorDefinition` has no observed/modelled field; `TemporalResolution` is
  `annual | quarterly | monthly | snapshot`. Movers, ranks and the % change cannot tell a projection apart.
- Value views: published, change (%), per inhabitant, per km² (`utils/value-view*.ts`, URL `values=`). No absolute
  difference: a share going from 4 % to 6 % shows as +50 %.
- Correlation templates: 23 in `environments/correlation-templates.ts` (`$localize`, area `data`), checked by
  `e2e/correlation-templates.spec.ts`. Research 07 lists 18 more questions on published data only (`correlations.md`
  §2a, ids and periods checked) and 4 "same thing, two sources" pairs (`app-design.md` §2.4).
- Derived datasets: ratio spec files (ADR-0012, ADR-0031), one numerator ÷ one denominator. Every input of the
  research's D1–D12 is published (checked: `ro-population-uat`, `ro-census-2021-uat`, `ro-vital-events-uat`,
  `ro-domicile-migration-uat`, `ro-school-population`, `ro-population-age-structure`, `ro-employees-uat`,
  `ro-census-2021-activity`, `ro-health-units-uat`, `ro-gva-nuts3`, `ro-employment-nuts3`, `ro-uat-land-fund`).
  The vital and migration rates carry no direction.
- Point overlays without `uat`: `earthquakes` (1,046 features), `air-quality-stations` (185), `weather-stations` (140),
  `osm-transport-stops` (16,855, GeoJSON). The OSM facility layers have it (`OsmLayers.AddPlace`, `locator.Find`).
- Two sources for one thing, measured by Research 07 on the published files: schools (87 UATs OSM > ministry),
  pharmacies (1,369 UATs INS > 0 and OSM 0), hospitals, beds, family doctors, population. Not reported anywhere.
- God's Eye: `gods-eye.component.ts` 2,300 lines, all state in the URL (`map-url-state.ts`, `UrlWrites`). No scenes.
- Last green: wave 12 (.NET 789, web 737, i18n 1108, e2e 143 + 2 skipped); baseline of this session: see Progress.

## Owner questions (recommendation first)

Asked at the start of the session together with the research decisions for waves 14–16 (answers recorded in bold).
1. **Integrity and crime counts per UAT?** **Owner, 2026-12-04 (unasked, two messages): yes, per UAT as well as per
   county** ("the purpose is to have the information explained in detail; a UAT is not that personal"). This replaces
   the earlier "county only" rule. Wave 15 builds them where a source exists (none per UAT was found by Research 07:
   TEMPO JUS tables are per county, DNA per territorial service, ANI national); wave 14 agent X looks for one.
   **Safeguards (owner, 2026-12-04): counts only (no names, case numbers, links to cases or accusations;
   presumption-of-innocence wording); indictments, convictions and offences solved never mixed; never laid over or
   templated with the mayor's party. Tiny counts are not suppressed.**

Research decisions for waves 14–16 (asked 2026-12-04; every recommendation taken):
- **Elections and census identity (wave 15):** turnout per UAT 2009–2026, the mayor's party per UAT (2012, 2020,
  2024; party only), census 2021 ethnicity, language and religion as full bars of every group; neutral colours, no
  better/worse, no ranks (ADR-0048).
- **Live data (wave 16):** only USGS earthquakes live in the browser; aircraft, ANM warnings and webcams wait for an
  M2 proxy; no API key in browser code.
- **Blank-licence sources** (CESTRIN, AEP turnout 2019–2026, SITUR, ms.ro): used, with "licence not stated" recorded
  in the source list, build report and credits.
- **New categories** with old `?category=` ids as aliases; **RO-ADAPT projections** published, RCP4.5 and RCP8.5,
  labelled "Modelled (scenario)"; **"God's Eye"** kept as the page name while Locatrix is non-commercial.
2. Catalog split shape (ADR-0044): **core + texts per language + details on demand**; or minify only; or one catalog
   per language. *Not asked; recommendation taken.*
3. Scenes (ADR-0043): **`scenes.json` in the country pack, checked by the build, published in the catalog**; or URL
   strings in `environments/`. *Not asked; recommendation taken.*
4. Directions of the derived indicators: **none** (green above, yellow below, as for the vital and migration rates
   they come from); beds per hospital and pupils per unit also none. *Not asked; recommendation taken.*
5. Two-source findings in public: **Data operations page + a "Data checks" dashboard tile, never as a value or rank**;
   or the build report only. *Not asked; recommendation taken.*
6. Difference view (ADR-0030 amendment): **offered for `aggregation: none` and modelled indicators; % change stays
   the only change view for sums**; or both views for everything. *Not asked; recommendation taken.*

## ADRs for this wave (written 2026-12-04, before phase 0; accepted by the owner the same day, "accept the ADRs as proposed")

- ADR-0041 indicator kind (observed / modelled) and scenarios (Research 07 ADR 2).
- ADR-0042 two-source checks (ADR 6).
- ADR-0043 scenes as country content (ADR 10, scenes part).
- ADR-0044 catalog split (new; performance).
- Amendments: ADR-0030 difference view (ADR 5); ADR-0012 signed sums in ratio specs; ADR-0013 `uat` on every point
  overlay.

## Phase 0 (main session, before the clones)

1. Baseline `./build-test.sh` green on the committed tree.
2. Contracts in `Locatrix.Domain` (additive only; A alone changes existing members later):
   - `IndicatorDefinition`: optional `Kind`, `Scenario` (+ `IndicatorKind` constants);
   - `PublishedCatalog`: optional `Scenes` (`SceneInfo`, `SceneView`, `SceneIndicator`, `SceneScatter`);
   - `Build/Checks.cs`: `ChecksArtifact`, `CheckFinding`, `CheckTestResult`, `CheckPlace`;
   - regenerate `schema/` (`Locatrix.Cli -- schema`) and `generated/artifacts.ts` (`npm run schema:types`); TS
     interfaces (`interfaces/catalog.ts`, new `interfaces/checks.ts`) re-export them.
3. Seams: `ICountryPack.ScenesFile` and `ChecksFile` (paths, may be null), `RomaniaPack` pointing at
   `Countries/RO/scenes.json` and `checks.json` (empty arrays); `Publishing/CatalogScenes.cs` (`Load` returns none;
   called where the catalog is written); `Pipeline/ChecksStep.cs` registered in `PipelineRunner`, doing nothing;
   `LocatrixDataSource.checks()` (static: `checks.json`; fake: empty) so C and the dashboard build on it.
4. Translation areas: `catalog` (A), `kinds` (K), `difference` (V), `checks` (C), `scenes` (S), `templates` (T); empty
   `src/locale/<area>.ro.xlf`, listed in `angular.json` and `ai_docs/i18n.md`.
5. Ports 4441–4448 in `ai_docs/agent-waves.md`; ADR index rows; green again (`dotnet build`, web unit suite).
6. `tools/agents/wave-clone.sh <scratchpad>/wave13 A:4441 K:4442 V:4443 D:4444 U:4445 C:4446 S:4447 T:4448`; one brief
   per agent (common + own); launch A, K, D, C, S on Opus and V, U, T on Sonnet, all at once.

## Agents

| Agent | Model | Task | Owns | Port |
|---|---|---|---|---|
| **A**, catalog split (ADR-0044) | Opus | Pipeline writes compact `catalog.json` (core, `schemaVersion` 2), `catalog-details.json` and `catalog-texts/<lang>.json` (core and details parts); audit every reader of the moved members (web: dataset detail, About/methodology, downloads, dashboard, dataset list, admin; .NET: tests through `RepoPaths`, localiser tests, place files) and move each to the right file. Web: `StaticDataSource` loads the core, the language's texts only off English, details on first need (`catalogDetails()`), a build mismatch reloads once; `FakeDataSource` too. Schemas for the new files, .NET tests validate them. Re-measure every page's catalog bytes; update `e2e/performance-budget.json` (`UPDATE_BUDGET=1`). **Acceptance:** ADR-0044 targets met (English ≤ 40 % of 272 KB gzip, Romanian ≤ 55 %); every page and download unchanged in content in both languages (e2e) | `Publishing/ArtifactPublisher.cs` (catalog writing), `Localisation/CatalogLocaliser.cs`, `Locatrix.Domain/Catalog/CatalogModels.cs` (existing members), `services/static-data-source.service.ts`, `data-source.service.ts`, `catalog-store.service.ts`, `utils/catalog-text.ts`, `testing/fake-data-source.ts`, consumers' details reads, `e2e/performance*`, `catalog.ro.xlf`, docs as Doc lines | 4441 |
| **K**, indicator kind (ADR-0041) | Opus | Spec schema + loader: `kind`, `scenario` per indicator (modelled needs a scenario). Place files: stand-outs and headline values skip modelled; ranks per indicator as today. Web: `utils/indicator-kind.ts` (`isModelled`, `kindLabel`), default period rule, movers/KPIs skip modelled (`dashboard-movers.ts`), category tile "includes modelled data", "Modelled (<scenario>)" in legend, tooltip, dossier, place page, table header, CSV note, PNG footer, embed; dataset list kind filter (URL `kind=`); % change not offered for modelled (`viewOptions`). Fake modelled dataset in `testing/` for specs and e2e. **Acceptance:** unit tests per rule; e2e with the fake data; no published byte changes except the schema | `Specs/dataset-spec.schema.json` + `DatasetSpecLoader.cs` (kind part), `Places/*` (stand-outs), `utils/indicator-kind*`, `utils/dashboard-movers.ts`, `dashboard-categories.ts`, legend/tooltip/CSV call sites (one line each), `dataset-list` filter, `kinds.ro.xlf`, `e2e/modelled.spec.ts` | 4442 |
| **V**, difference view (ADR-0030 amendment) | Sonnet | `utils/value-view-difference.ts` (pure, as `value-view-change.ts`): b − a, "pp" for % units, country reference, flags combined, places left out counted, CSV columns; option in `viewOptions` per the amendment; URL `values=diff&from=`; `lx-value-view-control` lists it; Explore and God's Eye through `viewValues` (no page logic). **Acceptance:** unit tests (unit rule, gaps, flags, reference); e2e: a share in Explore and God's Eye with `values=diff`, CSV columns, legend "(computed)" | `utils/value-view-difference*`, `utils/value-view.ts` + `value-view-url.ts` (difference lines), `value-view-control` (option), `difference.ro.xlf`, `e2e/difference.spec.ts` | 4443 |
| **D**, derived indicators (ADR-0012 amendment) | Opus | Ratio specs take signed sums (schema, loader, `RatioDatasetBuilder`, `RatioInputCheck`, `allowNegative`, formula text naming every term). New spec files: D1 absent-population share (2021); D2 natural change per 1,000 (2015–2025, from counts); D4 net domicile and residence migration per 1,000; D5 pupils per school-age child; D7 ageing index; D8 beds per hospital (if beds and units share the level and years; else report); D3 jobs per employed resident (2021); D11 agriculture's share of GVA and employment (nuts3); D12 arable, forest and built-up share of land (1990–2014). Romanian inline; no directions (question 4). Rebuild with `--only` (place files follow). **Acceptance:** unit tests for sums, missing terms, negatives; each dataset's counts and a hand-checked value for 3 places in the report; ratio check at start-up still exits 2 on a bad input | `Specs/*` (sum part), `Derived/*`, `Countries/RO/Specs/**` new files, `Localisation/ro` lines for them, tests | 4444 |
| **U**, `uat` on four overlays (ADR-0013 amendment) | Sonnet | `earthquakes`, `air-quality-stations`, `weather-stations`, `osm-transport-stops` get `uat` + `municipality` by point-in-polygon (the locator the OSM layers use); outside points counted in the report; catalog `properties` lists them; feature card links the place (it already does for OSM layers: check). Measure the stops file before/after; if it passes 5 MB, say so (tiles are wave 14). Rebuild the four overlays with `--only`. **Acceptance:** unit tests; every feature inside the country has a `uat` that exists in `entities.json`; sizes reported | `Overlays/EarthquakesOverlayBuilder.cs`, `AirQualityStationsOverlayBuilder.cs`, `WeatherStationsOverlayBuilder.cs`, `OsmTransportStops.cs`, their tests, `overlay-feature-card` (only if needed) | 4445 |
| **C**, two-source checks (ADR-0042) | Opus | `Countries/RO/checks.json` + schema + strict loader: schools (ministry vs OSM), pharmacies (INS vs OSM), hospitals (INS vs OSM, INS vs MS at county), beds (INS vs MS, county), family doctors (INS vs CNAS, county), population (domicile vs census 2021). `ChecksStep`: dependent of its inputs, fingerprinted, writes `checks.json` (credits of both sources) and one `info` issue per finding. Web: Data operations "Two sources" section (table per finding, places per test, both periods); dashboard "Data checks" tile (counts → Data operations) from `checks()`. **Acceptance:** the 87 / 1,369 counts reproduced (or the difference explained); unit tests; e2e: the tile and the section | `Pipeline/ChecksStep.cs`, `Checks/*` (new folder), `Countries/RO/checks.json`, `admin` component, `dashboard` tile (own component `data-checks-tile`), `checks.ro.xlf`, `e2e/checks.spec.ts` | 4446 |
| **S**, God's Eye scenes G0 (ADR-0043) | Opus | `Countries/RO/scenes.json` + schema + loader; `CatalogScenes.Load` validates every id and period against the catalog being written, drops and reports a bad scene. Scenes 1 Water's edge, 2 How far to care, 3 The register and the map, 10 Air we breathe, 4 Public money per person (fill only); texts from `gods-eye-design.md` §2, ask-only, both periods, Romanian inline. Web: "Scenes" cards at the top of the layer panel, banner with question, caveats and "Leave scene", `scene=<id>` while unchanged, "Open as a scatter" → Analytics correlation URL; keyboard and axe. **Acceptance:** loader tests (bad id dropped and reported); e2e: each scene opens with its layers and the banner, leaving clears it, the scatter link opens Analytics with x/y | `Countries/RO/scenes.json`, `Publishing/CatalogScenes.cs`, scene schema/loader, `components/gods-eye-scenes/*` (new), `gods-eye.component.ts/html` (panel slot + URL `scene`), `map-url-state.ts` (`scene`), `scenes.ro.xlf`, `e2e/scenes.spec.ts` | 4447 |
| **T**, correlation templates | Sonnet | Add 10–12 from `correlations.md` §2a (#1, 3, 4 lag, 5, 7, 9, 12, 14, 15, 18; #2 and #7 as 3D), each with periods checked against the catalog, an ask-only question, a look-for and the pitfall caveats of §5 (both periods named, shared denominator, selected subsets, small numbers). "Same thing, two sources": a template option `line: 'identity'` (45° line instead of the trend line, reading about agreement: places above/below, both dates); 4 pairs of `app-design.md` §2.4. Ids in area `templates`. **Acceptance:** `correlation-templates.spec.ts` opens every new template (n ≥ 3 points); unit test of the identity line | `environments/correlation-templates.ts` (new entries), `constants/country-content.constants.ts` (`line` field), correlation chart's line option, `templates.ro.xlf`, `e2e/correlation-templates.spec.ts` | 4448 |

Overlaps, merged by hand:
- A and every agent that reads the catalog: A changes how it is loaded, not the `Catalog` type's names. K, S and C add
  members only through phase 0's records. A owns `CatalogModels.cs`; nobody else edits it.
- A and S: both write the catalog (A the files, S the `scenes` member through `CatalogScenes.Load`). S's texts go
  through the translation table, which A splits: scene texts belong to the core part.
- K and D: both edit `dataset-spec.schema.json` and `DatasetSpecLoader.cs` (K: `kind`/`scenario`; D: sums). Merge D,
  then K.
- K and V: `viewOptions` (K: no % change for modelled; V: the difference option). Merge V, then K.
- K and S/C/A on the dashboard: K edits `dashboard-movers.ts` and `dashboard-categories.ts`; C adds its tile as its
  own component and one line in `dashboard.component.html`; A touches only data loading.
- C and T: C's pairs and T's two-source templates name the same indicators; no shared file.
- Generated files (`schema/*.json`, `generated/artifacts.ts`) are regenerated after the merge, never merged.

Merge order: U, D, V, K, T, C, S, A (data-only and pipeline first; the catalog split last, so it is checked against
everything the others added).

## Rules

As in `ai_docs/agent-waves.md`, plus:
- No new package. No new data source (wave 13 is "no new data"): every value comes from a published dataset.
- Texts ask and point, never state a result or a number (templates, scenes, checks).
- Two-source findings are never a value of a place, never ranked, never coloured better/worse.
- Pipeline runs only through `run-locked.sh pipeline` with `--only <ids>`; never a flood id; never a full `build`.
- A touches the published catalog's shape: its clone must run the full .NET tests and the whole e2e suite before it
  reports.

## Acceptance

- ADR-0041–0044 and the three amendments accepted by the owner (2026-12-04); each agent's acceptance above.
- The catalog split meets ADR-0044's targets; budgets re-measured.
- After the merge: plain `build` (every step runs once: code changed), then a second plain `build` keeps every step;
  `./build-test.sh` green; `npm run i18n:missing -- --strict` green.
- status, handoff, roadmap, index and the notes updated; Progress below has every number.

## Waves 14–16 (sketch; each gets its own plan, questions and ADRs first)

**Wave 14: cheap new data** (ADR-0045 point counts and line or time-filtered overlays, Research 07 ADR 4).
| Agent | Model | Task |
|---|---|---|
| P | Opus | ADR-0045: `point-count` spec kind (point-in-polygon per year, declared filters, border rule); earthquakes per UAT per year (USGS, `uat` from wave 13); NASA FIRMS hotspots per UAT + a yearly time-filtered overlay (CC0) |
| M | Sonnet | TEMPO per UAT as spec files: LOC108B permits, SOM101E monthly unemployed, ART107A, ART113A, TUR101C/102C, SCL105B–112B, GOS112B |
| N | Sonnet | TEMPO per county: TRN104F accidents, TAN0131 IGSU interventions, POP206C deaths by cause, PNS102D pensions, AGR301A/306A forests and timber |
| R | Opus | ANCPI cadastre progress per UAT, monthly (CC BY 4.0; check the last month with `package_show`) |
| H | Sonnet | Heritage: Wikidata LMI monuments overlay + counts per UAT (CC0, "subset of the official list"), INP museums; places of worship totals (by denomination waits for ADR-0048) |
| E | Sonnet | Small sources: teachers per county, PNRR EV chargers per UAT, ANAR rivers, lakes and dams overlay |
| W | Opus | Rail: stations and daily departures per UAT (timetable XML OGL-ROU-1.0 + community GTFS coordinates, MIT; stop ↔ station match reported) |
| X | Sonnet | Research only: per-UAT crime and integrity aggregates (owner, 2026-12-04: per UAT too): IGPR, Ministry of Justice, courts' portal, data.gov.ro, DNA/ANI; licence, format, coverage. Writes `Research/08-integrity-per-uat.md` |

**Wave 15: new kinds** (ADR-0046 public money and the shared name/CUI → SIRUTA matcher, ADR 3; ADR-0047 category
hierarchy, ADR 7 / ADR-0029 amendment; ADR-0048 sensitive indicators, ADR 8; ADR-0049 raster and large files, ADR 9;
ADR-0041 amendment for model spread).
| Agent | Model | Task |
|---|---|---|
| Q | Opus | ADR-0046 matcher (county + name → SIRUTA, villages rolled up, ambiguous and unmatched reported); procurement per UAT (SEAP, CC BY 4.0, MF CUI list) labelled "contract value, not spending" |
| F | Opus | Programme money per UAT: Anghel Saligny allocations and payments, PNDL I/II, PNRR (MDLPA), MIPE EU projects ("as of <date>") |
| R | Opus | RO-ADAPT projections per UAT/county/region (check `ID` = SIRUTA first), both scenarios as `modelled`, spread columns, compare band |
| L | Sonnet | APIA land use per UAT from the LPIS DBF only (streamed, ADR-0049) |
| V | Opus | Elections (per the owner's answer): turnout per UAT 2009–2026; mayor's party per UAT 2012/2020/2024 (party only); neutral colours, no ranks (ADR-0048) |
| J | Opus | Integrity and crime: TEMPO JUS107B/JUS104C/JUS109A per county; per UAT where wave 14's X found a source (owner, 2026-12-04); counts only, no names or cases, indictments never mixed with convictions, safeguards per the owner's answer |
| G | Sonnet | Category hierarchy (`parent`) and the moves (public-money, climate, hazards, land, heritage, society, civic, safety), old ids as aliases |
| P | Opus | Place-page sections: Public money, Climate outlook, Hazards, Getting around, Land, Heritage, Society and civic life, Two sources |
| M | Sonnet | MPs per county from cdep.ro (deputies per constituency, party at election and now, official counters, links to official pages; credit, no personal details) |

**Wave 16: live** (ADR-0050 live layers in a static site, ADR 1; ADR-0051 webcam discovery and health checks, ADR 10
second part; an M2 trigger amendment for the proxy).
| Agent | Model | Task |
|---|---|---|
| L | Opus | G1: God's Eye "Live" section (states, labels, age fade, pause, battery rules), History / Now switch, USGS earthquakes browser-direct (1 h / 24 h / 7 d), table rows, "Live summary" key, dossier "Around here now" (quakes) |
| E | Sonnet | EMSC cross-check layer (CORS `*`) and the 7-day quake replay from USGS's own feeds |
| T | Opus | G3 timetable clock: scheduled trains from wave 14's timetable, "scheduled, not live", departures in the dossier |
| W | Opus | Webcam discovery and health check at build time (no hard-coded list; only working cams; browser re-check); key and proxy per the owner's answer |
| — | main | M2 proxy decision note (aircraft, ANM warnings, Windy), per the owner's live-data answer |

## Progress

- 2026-12-04 (eleventh session): read the research and the roadmap; ADR-0041–0044 and three amendments written
  (proposed); plan written. Owner, mid-session: integrity and crime counts per UAT too (question 1).
- Baseline `./build-test.sh` on the committed tree: .NET, web 737, i18n 1108 green; e2e 136 passed, **7 failed**, all
  404s / `ENOENT dist/locatrix-web/browser/data/catalog.json`: the whole `dist` was rebuilt at 17:40:04 by something
  outside this session while the suite ran (the wave 11 "unexplained" failures look the same). Not reproduced on the
  next run.
- Phase 0 (main session): domain records (`Kind`, `Scenario`, `IndicatorKind`; `Scenes` + `SceneInfo`, `SceneView`,
  `SceneIndicator`, `SceneScatter`; `Build/Checks.cs`), schema rules (kind and test enums), `schema/checks.schema.json`,
  TS types and mirrors (`interfaces/catalog.ts`, `interfaces/checks.ts`, `contract.ts`); seams `ICountryPack.ScenesFile`
  / `ChecksFile` (+ embedded resources), `CatalogScenes.Load`, `ChecksStep` (DI, runner), scene texts in
  `CatalogLocaliser.Texts` and `localiseCatalog`, `LocatrixDataSource.checks()`; six area files; ports in
  `agent-waves.md`; ADR index rows. A first `dotnet build` was killed (exit 137, memory: 8 GB with the editor's C# tools
  loaded); `-m:1` builds fine, so the briefs say `-m:1`.
- Phase 0 green: `./build-test.sh` exit 0: .NET passed, web 90 files / 737 tests, i18n 1108/1108, e2e 143 passed +
  2 skipped (5.6 min).
- Clones: `wave-clone.sh … A:4441 K:4442 V:4443 D:4444 U:4445 C:4446 S:4447 T:4448`, 69 s, 197 GB free. Briefs in the
  session scratchpad `briefs13/` (common + one per agent). Launched at once: A, K, D, C, S on Opus; V, U, T on Sonnet.
- V finished first (~6 min): `utils/value-view-difference.ts` (+13 unit tests), `values=diff&from=`, 15 Romanian units,
  `e2e/difference.spec.ts` 3/3 (nuts3 `share_aged_65_plus`); web 750 tests, i18n 1123/1123 in its clone. Merged: 3
  taken, 3 new, 0 conflicts. Open for the owner: V leaves out places with a series break at either end (the change view
  keeps them); the legend names both periods ("Difference 2020–2024 (computed)").
- T finished (~9 min): 16 templates (10 2D, 2 3D, 4 two-source with `line: 'identity'`, `readAgreement`), `yFrom`
  on a template (`yfrom=`) for #1, #5, #12; n per template 42–3,181 (counted on the published data); web 743 tests,
  i18n 1200/1200, `correlation-templates.spec.ts` 4/4. Merged: 14 taken, 0 conflicts. To do after the merge: the
  two-source charts still show the r / R² boxes (ADR-0042 reads agreement, not correlation); the production build
  warned "initial 686.42 kB > 680 kB" (warning budget; error 720 kB) in T's clone: re-measure after the merge.
- U finished (~11 min): `Overlays/UatPlacing.cs` (shared `UatLocator`, `geo.outside` info issue); earthquakes 1,046
  features / 869 located / 177 outside (kept, no `uat`), air stations 185/185 (ANPM's text kept as
  `municipalityReported`), weather stations 140/139/1, transport stops 16,855/16,855; 0 unknown `uat` ids. Stops file
  5,475,707 → 5,771,177 B raw (514 → 535 KB gzip). .NET 791 (run through the test executable: `dotnet test --solution`
  said "Zero tests ran" in its clone), `overlays.spec.ts` 10/10. Merged: 8 taken, 1 new, 0 conflicts; raw cache synced.
  Open for the owner: the feature card lists `uat` as a row and links no place, for OSM layers too.
- Owner, 2026-12-04: "add the place link to the feature card". Main session: `overlay-feature-card` links the
  municipality row (or the `uat` row when a layer shows no name) to `/places/<uat>` for every point layer; Romanian
  `maps.overlayFeatureCard.openPlace`; new `overlay-feature-card.component.spec.ts` (3 tests); `e2e/osm.spec.ts` checks
  the pharmacy card's link. Under agent load, `osm` + `overlays` e2e: the link test passed twice; 2 other tests failed
  per run, different ones each time (map canvas or card not found in time): to re-check in the final quiet run.
- S finished (~21 min): 5 scenes (`waters-edge`, `how-far-to-care`, `register-and-map`, `air-we-breathe`,
  `public-money-per-person`) in `Countries/RO/scenes.json` + schema + strict loader (`SceneFiles.cs`), `CatalogScenes`
  checks every id (bad scene → `scene.invalid` error); `components/gods-eye-scenes`, `utils/scene-url.ts`, `scene=`
  dropped on any layer change; `fitBox(minZoom)` so UAT scenes open at zoom ≥ 8. .NET 817, web 749, i18n 1118,
  `scenes.spec.ts` 9/9, `gods-eye.spec.ts` 9 + 1 skipped alone (one timeout under load, then green). Catalog +5,019 B.
  Merged: 8 taken, 11 new, 0 conflicts. Outside its files: `DatasetSpecLoader.EmbeddedFiles` reads only `/Specs/`
  (else `scenes.json`/`checks.json` were read as specs). Open: overlay measures written as `overlay:measure` inside
  `SceneView.Overlays` (no typed member); `dotnet test --solution … --no-build -m:1` runs no tests (exit 5) — the
  briefs' `-m:1` hint was wrong for `dotnet test`.
- Owner, 2026-12-04: "add a typed measures field to the scene view". Main session: `SceneView.Measures`
  (`SceneMeasure(OverlayId, Property)`), loader rules (overlay ids only, a measure's overlay must be shown, one measure
  per overlay), validation against `OverlayStyle.Measures`, `scenes.schema.json`, `scenes.json` (air-we-breathe),
  `scene-url.ts` (`sceneOverlay` removed), TS mirror + contract, specs and `e2e/scenes.spec.ts`; ADR-0043 updated.
  .NET `CatalogScenesTests` 31/31 (3 new), web scene specs 12/12, both type-checks clean.
- K finished: optional `kind`/`scenario` read from specs (`IndicatorKindOf`), modelled indicators ranked only within
  their scenario and period, left out of movers, KPIs and stand-outs, no % change, labelled "Modelled (scenario)";
  `utils/indicator-kind.ts`. Merged: 30 taken, 4 merged, 7 new, 1 conflict (`value-view.ts`, with V): kept both, so a
  modelled indicator gets the difference view in place of the % change; the K unit test updated to say so. After the
  merge: .NET 842/842, web 795/795, lint and format clean. Open (wave 15): Analytics still opens a modelled indicator on
  its latest period, not on the one containing the build year.
- D finished: signed sums in ratio specs (`RatioTerm`/`RatioOperand`, 2–4 terms, `derived.missing-term`,
  `derived.term-no-period`, `derived.negative` / `derived.negative-kept` with `allowNegative`), `toYear`, ratio-level
  `notes`; 8 derived datasets (124 → 132): ro-absent-population-share, ro-population-change-rates, ro-ageing-index,
  ro-pupils-per-school-age-child, ro-beds-per-hospital, ro-jobs-per-employed-resident, ro-agriculture-shares-nuts3,
  ro-land-use-shares; every value hand-checked against its inputs (Alba Iulia, Cluj-Napoca, Bucharest, RO121, …).
  Catalog +12,070 B gzip. Merged: 7 taken, 3 merged, 10 new, 2 conflicts (`DatasetSpecFiles.cs`,
  `DatasetSpecLoader.cs`, with K): kept both (`kind`/`scenario` and `toYear`/`allowNegative`/operands). Open for the
  owner: 1,911 UAT-years have hospital beds but INS counts 0 hospitals (reported as a warning, not fixed).
- C finished: `Countries/RO/checks.json` (7 checks) + `Specs/checks.schema.json`, `Checks/` (strict `ChecksLoader`,
  `TwoSourceCheck`), step `checks` (a dependent of its inputs, kept when unchanged, `--only checks`); `CheckSide.Plus`
  (OSM schools + kindergartens vs the ministry's units, which include kindergartens); dashboard "Data checks" tile and
  Data operations "Two sources". Research 07 reproduced exactly: schools b-above-a 87, a-only 1,623, b-only 1;
  pharmacies a-only 1,369. `checks.json` 168 KB / 28 KB gzip. .NET 824, web 748, i18n 1138/1138, `checks.spec.ts` 3/3
  and axe green in its clone. Merged: 10 taken, 4 merged, 20 new, 1 conflict (`DatasetSpecLoader.EmbeddedFiles`, the
  same `/Specs/` fix as S: kept one, with C's comment). Open: Romanian texts of `checks.json` / `checks.ro.xlf` for a
  native reader; the tile counts distinct places (a b-only place is also b-above-a).
- A finished: catalog split (ADR-0044): `Publishing/CatalogFiles` writes `catalog.json` (core, compact, schema 2),
  `catalog-details.json`, `catalog-texts/<lang>.json` + `<lang>.details.json` (core last, one `generatedAt`), reads
  them back as one (v1 too); `[JsonIgnore]` members stay in memory (`SchemaBuilder.Close` no longer requires them);
  web: `catalogDetails()` on first need (dataset page, About, the feature card's notes), `?reload=` once on a build
  mismatch; performance spec measures the catalog per page (`dashboard-ro`, `dataset-detail`, `dataset-detail-ro`).
  In its clone: English pages 23 % of the 272,188 B base, English dataset page / About 40 %, Romanian dashboard 53.9 %.
  Merged: 25 taken, 9 merged, 4 new, 0 conflicts (the feature card keeps both the place link and A's notes input).
- After all merges (main session): .NET 893 built (2 published-data tests failed until the data was rebuilt in the new
  format); the two-source templates hide R² and the "linear association" sentence (ADR-0042; e2e checks it);
  `wave-status.sh` skips non-clone folders (A's scratch folder caused the false "deleted" lines); the `dotnet test`
  advice corrected in `agent-waves.md` and `build-and-run.md`; doc lines applied (new notes `web-value-views`,
  `indicator-kind`, `two-source-checks`). `node_modules` was reinstalled at 18:37 by something outside the session
  (MSBuild processes started 18:36, likely `./build.sh`), which broke one web test run; rerun.
- Data rebuild in the real tree: plain `build` 19 min 17 s, 150 steps ran (code changed everywhere: K, D, U), exit 0:
  90 published, 60 partial, 0 stale or failed; catalog schema 2, 132 datasets, 1,011 indicators, 11 overlays,
  5 scenes; `checks.json` 7 findings with C's counts. Second plain `build` 3.5 s: 148 kept, `geography` and
  `catalog-texts` ran as on every build; `build-inputs.json` identical.
- Catalog sizes after the rebuild (gzip -9): core 65,304 B (24 % of the 272,188 B base); details 49,935; texts
  `ro.json` 89,022, `ro.details.json` 60,174. Romanian dashboard core + texts 154,326 B = **56.7 %, over ADR-0044's
  55 %** (D's, K's and S's new texts are core texts, as A expected). Owner choice: move indicator descriptions to the
  details (A's next step, ~19 KB gzip + translations; Explore then loads the details) or accept ~57 %.
- `./build-test.sh` on a quiet machine: exit 0 in 5.5 min: .NET 893/893, web 101 files / 815 tests, i18n 1266/1266,
  e2e 162 passed + 2 skipped (the overlay tests that failed under agent load, the scenes on the rebuilt catalog, the
  feature card's place link, the hidden R² on two-source examples and the performance budgets all pass). Production
  build warning: initial 687.92 kB > 680 kB (error 720 kB). Wave 13 done; status, handoff, roadmap and notes updated.
