# Handoff (2026-12-03, fourth session: parallel agents, wave 3)

## Opening prompt for the next session

> Read CLAUDE.md, ai_docs/index.md, ai_docs/handoff.md and ai_docs/status.md. Nothing since commit 62b8043
> ("restructure") is committed; git is mine. Run `./build-test.sh` to confirm the tree is green, then continue
> with the next task in status.md.

## State

- 2026-12-03 (fourth session, wave 3: more open Romanian sources). All work in the working tree, uncommitted.
  Plan and progress: Documentation/Roadmap/agent-plan-2026-12-03.md; results: status.md (Wave 3).
- Merged and regenerated: K floods, L exams (ADR-0020), M local budgets, O county series, plus main-session fixes
  (`--only a,b`, 3 GiB heap cap, RawStore timeouts/empty bodies, analytics-url e2e locator).
- Same day, owner "A, split per year, and do the queued round": observations over 5 MiB published per year (ADR-0009
  amendment); flood tile polygons kept under MapLibre's limits (ADR-0016 amendment); M3 (ADR-0021, renames, 2004–2005,
  council sums), O3 (yearbook signs, family doctors per 10,000), L3 (Bac 2015 session 2 left out, reported) merged.
  `./build-test.sh` green (.NET 440, web 165, e2e 42 + 1 skipped).
- Then (owner: "start loading only the years a view needs"): manifests carry `coverage`; God's Eye, Explore and the
  correlation panel load one year, dossiers each indicator's latest year for the place, time series all years
  (ADR-0009 second amendment of 2026-12-03). TEMPO answered again (~06:20): N resumed with the POP107D extension.
- Then N merged (TEMPO water/sewer/health per UAT, three ratios, `ro-population-uat` from 1992) and regenerated. The
  dossier's year-by-year search was replaced by the manifest's `earlier` list (sparse TEMPO indicators made it load
  every year). `./build-test.sh` green (.NET 455, web 176, e2e 42 + 1 skipped); browser-checked. No agent clones left.
- Then (owner: next task, and "do the grid map layer too"): census population grid per UAT and as a map layer
  (ADR-0022, `ro-population-grid-uat`, `ro-population-grid`).
- Merge tooling (session scratchpad): `scripts/merge-agent.sh <clone>` (BASE=<baseline> env), `scripts/resolve.py`
  (keeps both sides of append-only conflicts; check rewritten sections by hand).

## Owner decisions needed

- Basemap (ADR-0019) and OSM (ADR-0018) questions from 2026-12-02 are still open (clip margin, stops as tiles, ODbL
  line in Analytics CSVs, operators).

## Owner decisions and preferences (keep)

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
