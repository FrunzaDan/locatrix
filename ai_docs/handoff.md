# Handoff (2026-12-04, seventh session: waves 7, 8 and 9)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, ai_docs/handoff.md, ai_docs/status.md and Documentation/Roadmap/roadmap.md.
> Nothing since commit 400c1ae is committed (waves 6–9 included); git is mine. Run `./build-test.sh` to confirm
> the tree is green. Waves 7–9 are done. Ask me the wave 9 questions in status.md (directions, age by sex, data size),
> then plan wave 10 (place artifacts, place pages and search; roadmap workstream D) across agents in APFS clones.

## State

- 2026-12-04, seventh session, wave 9 (agent-plan-2026-12-04c.md): T (TEMPO UAT matrices, dwelling stock from
  1990), A (age groups, land fund, census tables), E (NUTS 2 regions, Eurostat; ADR-0035), O (OSM counts, distance;
  ADR-0036), H (ANMCS, CNAS, INSP) merged; 124 datasets, 665 MB; full rebuild clean; `./build-test.sh`: BUILDTEST9.
  Before merging, copy each agent clone's `data/raw` into the real cache (`rsync -a --ignore-existing`) so the full
  build does not download again.
- 2026-12-04, seventh session, wave 8 (agent-plan-2026-12-04b.md): S (spec files, ADR-0031), P (country pack,
  ADR-0032), J (JSON Schemas + generated TS, ADR-0033), D (dependents, kept boundaries, `--changed`, ADR-0034) merged;
  Geofabrik https → http redirect handled over https only (`HttpsUpgradeRedirectHandler`); full rebuild
  byte-identical to before; `./build-test.sh`: green (.NET 604, web 416, i18n 789/789, e2e 80 + 1 skipped).
- Adding a dataset of a known kind (TEMPO locality, Eurostat regional, ratio) is now one file in
  `Countries/RO/Specs/<category>/`; see `ai_docs/build-and-run.md` and ADR-0031.
- 2026-12-04, seventh session: wave 7 (agent-plan-2026-12-04.md) merged — K2 (Explore link), Q2 (credits in
  published files), C (correlation: % change, log, lag, dot size; ADR-0030), R (7 datasets, dwelling break flag);
  3 correlation examples added; full pipeline rebuilt (18 min); `./build-test.sh` green (.NET 522, web 416, i18n
  789/789, e2e 80 + 1 skipped).
- Merge tooling (session scratchpad, gone after a reboot): `merge-agent.sh <clone> [base]` — rsync -c lists the
  agent's changes against the base clone (skips public/data, data/, build outputs, src/UI/tmp), takes the agent's file
  where the real tree equals the base, else `git merge-file` (markers on conflict). Clones `cp -cR` taken together.

## Docs layout (2026-12-03)

- `ai_docs/status.md` is now the current state only. The full log of finished work moved verbatim to
  `Documentation/Roadmap/history.md`. The roadmap was rewritten with workstreams A–F, a wave sequence, owner
  decisions O1–O10 and risks R-01 to R-14.

## Earlier sessions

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
