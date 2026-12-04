# Handoff (2026-12-04, eleventh session: wave 13 done)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, ai_docs/handoff.md and ai_docs/status.md, then
> Documentation/Roadmap/agent-plan-2026-12-04h.md (wave 13 and the sketch of waves 14–16) and the roadmap's "Re-plan"
> section. Git is mine: check `git status` (waves 12–13 and the research are uncommitted unless I say so) and run
> `./build-test.sh`. Then write the wave 14 plan (cheap new data) in Documentation/Roadmap/agent-plan-<date>.md in the
> format of 04h, with ADR-0045 (point counts per UAT) before or in phase 0; ask me the open owner decisions (one set,
> recommendation first: the Romanian catalog bytes over ADR-0044's 55 %, V's series-break rule, the bundle warning),
> then run phase 0 and the agents per ai_docs/agent-waves.md, merge, rebuild the data and keep `./build-test.sh` green.

## State

- 2026-12-04, eleventh session, wave 13 (agent-plan-2026-12-04h.md; Progress has every number): owner answers O13–O16
  (integrity and crime counts per UAT and per county, counts only; turnout, mayor's party and census identity as full
  bars, neutral, no ranks; only USGS live, browser-direct, the rest via an M2 proxy; blank-licence sources with the gap
  recorded, new categories with aliases, RO-ADAPT shown as modelled, "God's Eye" kept); ADRs 0041–0044 and the
  0012/0013/0030 amendments accepted. Phase 0 by the main session (kind/scenario, scenes and checks seams, six i18n
  areas). Eight agents (A, K, D, C, S Opus; V, U, T Sonnet), 6–57 min each; 4 merge conflicts (value views K+V; spec
  files K+D twice; the `/Specs/` filter S+C), all kept both sides. Owner requests done in the session: the feature
  card links the place; typed scene `measures`. Main session after the merge: R² and "linear association" hidden on
  two-source charts, `wave-status.sh` fixed, `dotnet test` advice corrected, three new notes. Green: .NET 893, web
  815, i18n 1266, e2e 162 + 2 skipped; data rebuilt (150 steps, then 148 kept).

- 2026-12-04, tenth session, wave 12 (agent-plan-2026-12-04g.md; Progress has every number): owner answers: data stays
  in git for now (bundle tooling + ADR-0039 proposed), tests on the fetched bundle later, dark mode system + switch,
  failing e2e budgets; host prep and "hold the level while playing" taken as recommended. Seven agents (K, N Opus; G,
  F, V, H, S Sonnet), 4–35 min each; 3 merge conflicts (per-capita spec; image export colours vs layout). Main session
  after the merge: theme on God's Eye's overlay legend and About's swatches, map N/P steps from the last requested place
  (`stepRequested`), budgets re-measured (bundle warning 680 kB / error 720 kB). Green: .NET 789, web 737, i18n 1108,
  e2e 143 + 2 skipped. The owner's candidate sources and the research that followed: `Documentation/Research/07-candidate-sources/`
  (14 agents, README first). The roadmap was re-planned (waves 13–16, workstreams G, H, I). The owner starts a new
  session to plan and run the waves.

- 2026-12-04, tenth session, wave 11 (agent-plan-2026-12-04f.md; Progress has every number):
  - baseline green; phase 0 by the main session (value-view seam `utils/value-view*.ts`, `lx-value-view-control`, URL
    `values=…&from=&pop=`, empty slots `lx-period-player` / `lx-image-export` / `/embed/map` outside the shell,
    `countryContent.areaIndicators`, translation areas `values time change perCapita exports embed dashboard`); green;
  - seven agents in APFS clones at once (R, H, W Opus; P, E, Q, B Sonnet), 7–23 min each; 3 merge conflicts;
  - fixes after the merge: `ViewInputs.context` required (embed and player had left it out), place-page image button
    spacing (axe target-size), one P e2e test adjusted to W's change option;
  - real tree: plain build 6 min 30 s once, then 2.5 s; report 5.7 → ~3.0 MB + `build-inputs.json` 2.7 MB;
  - `./build-test.sh` green (4 min 36 s; 777 / 687 / 1091 / e2e 121 + 1 skipped) after one run with 5 unexplained e2e
    failures (missing dist data mid-run) that did not come back;
  - briefs said `npx playwright test e2e/x.ts`; it needs `-c e2e/playwright.config.ts` or `npm run e2e -- e2e/x.ts`
    (now in `agent-waves.md` and `e2e-tests.md`).

- 2026-12-04, ninth session, wave 11a (agent-plan-2026-12-04e.md; Progress section there has every number):
  - The tree was green before the wave except `a11y-keyboard.spec.ts:63`, which turned out to be an app bug (the map's
    centre announcement never re-checked after late rendering; C fixed it with `map.on('idle')`).
  - T ran first and alone, then K, N (Opus), D and C (Sonnet) in clones made by T's `wave-clone.sh`. 3 doc conflicts,
    all `database.md`/D's split; `PipelineRunner` (K + N) merged cleanly.
  - Main-session joins: `--force` rebuilds the place files fully; K's places code hash is part of N's place-file format;
    `merge-agent.sh` refuses to merge a clone into itself; `CLAUDE.md` note limit ~60 lines.
  - Result:
    - a no-change `build` takes 2.8 s instead of ~20 min;
    - a first full build with the flood cache takes 6.5 min;
    - `--only <dataset>` place files take ~3 s;
    - `check.sh` checks changed files in ~30 s;
    - notes are split so an agent reads ~19 KB instead of ~31 KB.
  - `data/raw/_computed/flood-analysis/` holds the 27 MB flood cache (git-ignored; `--refresh` clears it).

- 2026-12-04, eighth session, wave 10 (agent-plan-2026-12-04d.md):
  - The owner's answers at the start: all 141 wave 9 directions kept; the OSM distances lower-is-better; age by sex
    waits for O7; place files with full series.
  - Phase 0 by the main session, before the clones:
    - the place-file contract (`Locatrix.Domain/Places/PlaceModels.cs` → `schema/place.schema.json` → generated TS,
      `interfaces/place.ts`);
    - `LocatrixDataSource.place()`, `PlaceStore`;
    - one translation area file per agent.
    This kept the merge conflicts to 5 trivial ones.
  - Eight agents:
    - P: place files, ADR-0037;
    - G: place page;
    - S: search;
    - R: dossier and compare on place files;
    - V: distribution strip and band rank;
    - M: About page;
    - F: changelog and freshness;
    - Q: ratio-input check at start-up, credits in boundaries/entities/PMTiles, a download-credits e2e, ICU point
      counts.
    Then a G follow-up: one set of rank words (V's `utils/distribution.ts`) and band ranks in the dossier.
  - A usage limit stopped six agents at 10:40. They resumed from their transcripts after the reset.
  - Main-session fixes:
    - ties share ranks everywhere (`rankMap`), and the pipeline's percentile uses the web formula;
    - `PlaceStore` caches one request per place;
    - the e2e `DatasetEntry` type.
  - Place files: 449–455 MB. The owner first chose to keep them out of git, then (same day) to **commit** them. The
    `.gitignore` line is gone; `build.sh` step 4/5 and `run.sh` rebuild them only if the folder is missing.
  - Measured: a UAT dossier/place page reads a 167 KB place file instead of 174 MB of datasets.
- Last runs: see status.md "Last verified". Older sessions: `Documentation/Roadmap/history.md` ("Handoff notes moved").
- Wave 11a planned and decided (plan 04e): skip unchanged steps on a plain `build` plus a flood cache (K),
  incremental place files (N), wave tooling (T), docs diet (D), quick checks (C).
- Docs diet (wave 11a, agent D): `api.md` and `angular-frontend.md` split into focused notes (pipeline*, geography, place-files, web-*, gods-eye, place-page-search); every note ≤ 60 lines; `index.md` says what each covers.
- Wave tooling: `tools/agents/` (`merge-agent.sh`, `run-pipeline-locked.sh`, `run-ui-locked.sh`; locks in
  `$LOCATRIX_LOCK_DIR`, default `$TMPDIR/locatrix-locks`), copied from the session scratchpad so a reboot no longer
  loses them. The full web suite takes 4 s and needs no lock; e2e and `npm run build` do.

## Owner decisions needed

- Wave 13: the Romanian dashboard loads 56.7 % of the old catalog bytes (ADR-0044 target 55 %): move indicator
  descriptions to the details (A's next step) or accept; V leaves series-break places out of the difference view
  (the change view keeps them); 1,911 UAT-years with hospital beds but 0 hospitals in INS (D; reported only); the
  initial bundle 687.92 kB (warning 680, error 720); Romanian texts of `checks.json`, `checks.ro.xlf` and the scenes.
- Wave 12: dark sequential ramps lifted or reversed (K kept lifted); the plain basemap's dark flavor (`black` or
  `dark`); should an expired flood package fail every build (today: exit 1) or only warn; when to move the data out of
  git (ADR-0039 steps); which live data, if any, Locatrix shows (Research 07, group D).
- Native-speaker review of the Romanian; "de" after 20+ in U's table count and `core.paginator` (owner: later).
- Ratio flag inheritance in general (L added an opt-in `CarriedFlags`; R described the general case).
- T's localisation choices (plan 03c): "God's Eye" untranslated, formal Romanian, "flag" = "marcaj"; a native
  speaker's review before release.
- L: should county/national OSM totals (sums of mapped places) get a "lower bound" flag? Keep "none mapped" zeros out
  of ranks (L's choice)?
- Basemap (ADR-0019) and OSM (ADR-0018) questions from 2026-12-02 are still open (clip margin, stops as tiles, ODbL
  line in Analytics CSVs, operators).

## Owner decisions and preferences (keep)

- 2026-12-04 (eleventh session, wave 13 planning, plan 04h):
  - **integrity and crime counts per UAT as well as per county** (owner: "the purpose is to have the information
    explained in detail; a UAT is not that personal"; replaces "county only"). Safeguards kept: counts only (no
    names, case numbers, links to cases or accusations; presumption-of-innocence wording); indictments, convictions
    and offences solved never mixed; never laid over or templated with the mayor's party. No suppression of tiny counts;
  - elections: turnout per UAT 2009–2026, the mayor's party per UAT (party only), census 2021 ethnicity, language and
    religion as full bars; neutral colours, no ranks (ADR-0048, wave 15);
  - live data: USGS earthquakes browser-direct only; aircraft, ANM warnings, webcams wait for an M2 proxy; no key in
    browser code;
  - accepted: blank-licence sources with "licence not stated" recorded; new categories with old ids as aliases;
    RO-ADAPT projections (RCP4.5 and RCP8.5, labelled modelled); the page name "God's Eye" kept while non-commercial.
- 2026-12-04 (tenth session, research): cdep.ro (deputies per county, member records, roll-call votes) may be reused
  with credit (source named and linked); it is public information, free and reusable commercially too (owner, on legal advice, as for INS). Separately, **Locatrix is non-commercial for now** (owner, 2026-12-04; it may
  change and the owner will say; until then non-commercial-only sources such as OpenSky, adsb.fi and Open-Meteo's
  free API are allowed, each with its terms recorded so it can be dropped).
  Personal details (birth date, addresses, CV) are never published. Wave 13+ waits for the owner's new session.
- 2026-12-04 (tenth session, after wave 11; "go with your recommendations", roadmap O11, all done): `build-inputs.json`
  ships in `dist/`; per inhabitant "both": the level's population year, and a place without it takes its own latest
  earlier one; the played legend says "average of every year played" for a total; category tiles link to
  `datasets?category=`; monthly/quarterly movers compare with a year earlier; the host lets only `/embed/*` be framed.

- 2026-12-04 (eighth session):
  - wave 9's 141 directions are kept, and the OSM distances are lower-is-better;
  - age by sex waits for O7;
  - place files hold full series and are **committed** (after first choosing to keep them out of git the same day);
  - ties share ranks;
  - "use more agents": waves are split across many agents;
  - wave 11a: mixed models (Sonnet for well-specified agents, Opus for the pipeline), dev scripts in the repo
    (`tools/agents/`, `check.sh`; no CI), the flood cache under `data/raw`;
  - pipeline steps run only when something they depend on changed (agent K, wave 11a).

- 2026-12-04 (seventh session): "go with your recommendations": O5 yes (JSON spec files for known dataset kinds,
  wave 8); O7 yes (generated data out of git as a versioned bundle, release wave; the owner does the git side); wave 7
  questions keep the agents' defaults; dwelling stock to 1990 and INS's AGR101B "official area" queued for wave 9.

- 2026-12-03 (sixth session): "place" = "loc"/"locuri" (or "locație"), "localitate" for a town or city, "județ"
  for a county; "de" after 20+ left as each message has it for now; `country-content.ts` keeps its level plurals.

- 2026-12-03 (fifth session): `$localize`, one build per language; malformed ids fixed with former ids kept; ODbL
  line in every download; N / P map keys; `@axe-core/playwright` (MPL-2.0, dev-only) approved; God's Eye table in
  the URL (`?table=1`); bivariate table lists both indicators; flags in the "Highest" lists; Explore CSV has the
  verdict; `geo.lau_code` is info; old links switch to the new id silently; TEMPO retries not in the report; keep
  "(UAT)" on the Dashboard; OSM "none mapped" and the Excel note done.

- Never commit, push or add CI files; the owner does git and CI.
- 2026-12-03: INS data may be used (public data; R-03 closed). Take ALL available public data (every year and column;
  OGL-ROU-1.0 is fine); never ask publishers for missing data; when both options are cheap, publish both. County
  councils' budgets published separately; own revenue without income-tax shares added. County ratios on resident and
  domicile population. Electric-car share higher-is-better (Reg. (EU) 2023/851). Exams: < 10 candidates withheld. Dataset size: split per year (option A). Size after the TEMPO wave accepted (option c: health units 81 MB,
  `public/data` 305 MB; zeros are source values and stay; no new format until R-07's trigger).
  3 GiB heap cap for the CLI; `--only` takes several ids. No email to IGSU (flood data expires 2027-02-24).
- 2026-12-02: POIs from OpenStreetMap (Geofabrik, separate ODbL artifact); a self-hosted basemap is approved and
  `pmtiles extract` may be run; ADR-0017 (risk-zones FileGDB reader) accepted in advance; its download is allowed.
  Census 2021 tables: commercial use allowed (TEMPO decision extended). ExcelDataReader (MIT) approved for .xls.
  As/Cd/Ni/BaP above their target values are rated red (in force today), not amber.
  Basemap self-hosted, on localhost for now, host changeable by configuration only; production host: next to the
  app (`<app root>/basemap/`), refreshed weekly. Map labels in English; a Romanian localisation (i18n) will follow, and the map labels
  then follow the app's language. No email to IGSU. A data
  disclaimer is shown (done: `lx-data-disclaimer`). Bad-link notice on Explore and God's Eye too (done 2026-12-03).
  A per-UAT "pharmacies per 10,000 inhabitants" dataset, published as ODbL (agent H).
- Colours say better or worse against a cited reference (national value, EU limit), with icon + words.
- INS data is used unaltered with "Source: INS (www.insse.ro), TEMPO-Online"; commercial use allowed.
- A rule that exists only from 2030 is rated amber when exceeded, never red; one-year ozone counts are an
  indication, not the legal three-year check.

## Worth knowing

- Waves (wave 10): a phase 0 by the main session (shared contracts, translation area files, route slots and owned
  files per agent) keeps conflicts trivial. Generated files (`schema/*.json`, `generated/artifacts.ts`) are
  regenerated after a merge, never hand-merged. Agents measure and report sizes and bytes; the main session re-measures
  on real data.
- Place files: `build --only places` (~75 s, reads every published value); `PlaceStore` (null when the catalog lists
  none for a level); `testing/place-fixture.ts` and `testing/place-file-builder.ts` for specs; ranks via `rankMap` /
  `positionOf`.

- Parallel agents: clone with `cp -cR` (APFS, instant); worktrees start from HEAD, which lacks the uncommitted work.
  Merge script used this session: scratchpad `merge-agent.sh` (diff3 against the baseline clone; skips public/data).
- E1a lists every day for sampled pollutants and marks unsampled days −1: time coverage = valid days ÷ calendar days
  (`SampledSummary`); ANPM samples metals 8 weeks a year (56 days).
- `TempoLocalityBuilder` takes matrices without a category dimension (`Option: null`) and sums a no-Total
  dimension only when listed in `SumOver`; census builders share `CensusAgeBuilder.MatchUat()` and its `Renamed` list.
- Flags: `ObservationIndex.flag()` + `valueFlag()`/`flagLookup()` (utils/flags.ts); specs use `testing/flagged-data.ts`.
- Basemap: `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- basemap` (or `./run.sh --fetch-basemap`) once;
  without it the maps fall back to OpenFreeMap. The host is one string: `environments/*.ts` → `basemapsAt('<url>/')`.
- OSM: rebuild with `build --only ro-osm-pharmacies`, `osm-pharmacies`, `osm-transport-stops` (~40 s each with the
  335 MB PBF cached in `data/raw/geofabrik`). An artifact with its own `licence` overrides the source's in the UI.
- Analytics URL: the page is the only URL writer; panels emit `{state, notices, query}` and a stale report is ignored.
  Specs that render charts need `provideEchartsCore` with a never-resolving loader and a stubbed `ResizeObserver`.

- Check an archive independently: scripts in the session scratchpad used the `pmtiles` JS reader and
  `@mapbox/vector-tile` (npm, BSD-3) to decode every tile. Running a downloaded `pmtiles` Go binary was refused
  by the permission classifier; the JS readers replace it.
- Playwright hover polls: `locator.textContent()` waits for the element; use `count()` first, and move the
  pointer between tries (no mousemove fires for an unchanged position).
- Boundary levels can be tiled: `VectorTiler.TileCoverage` (NTS `CoverageSimplifier`) keeps shared borders; the map
  takes `{url, layer, ids}` and uses `promoteId` + `sourceLayer`; frame places from `bounds-<level>.json`, never from
  clipped tile geometry. `LocatrixDataSource.boundaryBounds` is abstract: every data source must implement it.
- EU law texts: legislation.gov.uk `/eudr/<year>/<n>/annex/<roman>`; EUR-Lex returns an empty 202 to fetchers.
- e2e fixtures read `src/UI/dist`: run `npm run build` before `npm run e2e`.
- `cat`/`ls` are aliased (bat/eza): use `command cat`. In zsh quote globs such as `--include='*.ts'`.
- Population grid: `build --only ro-population-grid` rebuilds the overlay and the per-UAT dataset (~35 s; source
  `data/raw/gisco-census-grid`, 13 MB).
- Rebuild artifacts: `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build --only <id>[,<id>…]`; floods together:
  `--only ro-flood-zones,ro-flood-zone-share` (one ~15 min analysis instead of two).
