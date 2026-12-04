# Handoff (2026-12-04, eighth session: wave 10, and wave 11a planned)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, ai_docs/handoff.md, ai_docs/status.md, Documentation/Roadmap/roadmap.md and
> Documentation/Roadmap/agent-plan-2026-12-04e.md. Wave 10 is done (plan 04d); git is mine, so check `git status`
> for what I have not committed yet. Run `./build-test.sh` to confirm the tree is green. Then run wave 11a (faster
> development, plan 04e; my decisions are in it): agents K and N on Opus, T, D and C on Sonnet, each in an APFS clone
> with the scripts in `tools/agents/`. Merge T first so the others use its locks.

## State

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
- Last runs: see status.md "Last verified".
- Wave 11a planned and decided (plan 04e): skip unchanged steps on a plain `build` plus a flood cache (K),
  incremental place files (N), wave tooling (T), docs diet (D), quick checks (C).
- Wave tooling: `tools/agents/` (`merge-agent.sh`, `run-pipeline-locked.sh`, `run-ui-locked.sh`; locks in
  `$LOCATRIX_LOCK_DIR`, default `$TMPDIR/locatrix-locks`), copied from the session scratchpad so a reboot no longer
  loses them. The full web suite takes 4 s and needs no lock; e2e and `npm run build` do.

## Docs layout (2026-12-03)

- `ai_docs/status.md` is now the current state only. The full log of finished work moved verbatim to
  `Documentation/Roadmap/history.md`. The roadmap was rewritten with workstreams A–F, a wave sequence, owner
  decisions O1–O10 and risks R-01 to R-14.

## Earlier sessions

- 2026-12-04, seventh session: waves 7 (plan 04: Explore link, credits in files, correlation options; ADR-0030),
  8 (plan 04b: spec files, country pack, JSON Schemas, dependents/`--changed`; ADR-0031–0034) and 9 (plan 04c: TEMPO UAT
  matrices, age groups, NUTS 2 regions, OSM counts and distance, health lists; ADR-0035, 0036). Before merging, copy
  each agent clone's `data/raw` into the real cache (`rsync -a --ignore-existing`) so the full build does not
  download again.

- 2026-12-03, sixth session: wave 6 (agent-plan-2026-12-03d.md) merged — X (ADR-0029 catalog texts), GE, U, V, W1,
  W2; data rebuilt; missing translations are a build error; `./build-test.sh` green (.NET 497, web 366, e2e 74 + 1
  skipped). Another session (rating colours, motion) worked in the same tree meanwhile; its files merged cleanly.
- 2026-12-03, fifth session. All work in the working tree, uncommitted. Plans and progress:
  Documentation/Roadmap/agent-plan-2026-12-03b.md (wave 4: P ids, Q download credits, R flags, S accessibility) and
  agent-plan-2026-12-03c.md (wave 5: T localisation foundation; small UI tasks G, H, J, K, L, M, N).
- Wave 4 merged, full pipeline rebuilt (UAT ids `RO_<SIRUTA>`, former ids kept), `./build-test.sh` green (.NET 468,
  web 246, e2e 54 + 1 skipped; 14 load timeouts passed on re-run).
- Wave 5 merged: T (ADR-0026, `/en/` + `/ro/`, 72 texts translated), G (new-tab links, no title-only meaning), H (break
  line follows the legend), J (levels from the catalog, `APP_CONFIG.countryContent`), K (copy link, map keys help),
  L (ADR-0027 coverage gaps; OSM pharmacies rebuilt), M (Excel parts, ADR-0025 amendment), N (named paginators).
  Web 325 after the merges; the full `./build-test.sh` run is recorded in the plan's progress.
- Merge tooling (session scratchpad, gone after a reboot): `merge-agent.sh <clone>` (BASE=<base clone>), diff3 per
  file, skips `public/data`. Each agent's base clone must be taken at the moment its clone is taken.
- Machine load: eight agents at once pushed the load average to ~90 and made e2e time out; run e2e when they finish.

## Owner decisions needed

- Native-speaker review of the Romanian; "de" after 20+ in U's table count and `core.paginator` (owner: later).
- Ratio flag inheritance in general (L added an opt-in `CarriedFlags`; R described the general case).
- T's localisation choices (plan 03c): "God's Eye" untranslated, formal Romanian, "flag" = "marcaj"; a native
  speaker's review before release.
- L: should county/national OSM totals (sums of mapped places) get a "lower bound" flag? Keep "none mapped" zeros out
  of ranks (L's choice)?
- Basemap (ADR-0019) and OSM (ADR-0018) questions from 2026-12-02 are still open (clip margin, stops as tiles, ODbL
  line in Analytics CSVs, operators).

## Owner decisions and preferences (keep)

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
