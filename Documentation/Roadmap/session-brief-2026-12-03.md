# Session brief: Locatrix, state and plan (2026-12-03)

Paste this into a new session. It stands alone. The full detail is in the repo files named below.

## Start here

1. Read `CLAUDE.md`, `ai_docs/index.md`, `ai_docs/status.md`, `ai_docs/handoff.md` and
   `Documentation/Roadmap/roadmap.md`.
2. Run `./build-test.sh` to confirm the tree is green. It was last green on 2026-12-03: .NET 497, web 366,
   `i18n:missing --strict`, e2e 74 + 1 skipped (the skipped one needs the public basemap). It has not been run
   since the docs were rewritten.
3. Start **wave 7** (below). Ask the owner about **O5** and **O7** before starting wave 8.

## What Locatrix is

A location-intelligence site for Romanian public data. A .NET 10 console pipeline (`src/API/LocatrixApi/`)
downloads cited sources, matches them to counties and UATs (municipalities, id `RO_<SIRUTA>`) and publishes
JSON, GeoJSON and PMTiles into `src/UI/public/data/`. An Angular 22 app (`src/UI/`) reads only those files.
There is no runtime API or database until Milestone 2 (ADR-0001).

## Rules that must hold

- Never show an invented number. Every value comes from a cited source through the pipeline. Computed values
  are marked as computed.
- Never drop a source problem silently. It goes to the build report and the Data operations page; a failed
  dataset stays "stale" with its previous version.
- No hard-coded country, level ids (`'nuts3'`/`'lau'`) or level words in the web app. Use `APP_CONFIG` and the
  catalog.
- The backend is .NET 10 only (no Python), a modular monolith.
- Check the licence of every new dependency and data source. Runtime UI dependencies must be MIT, Apache-2.0
  or BSD.
- Nothing is called working until it has been built, tested and run. Data changes are checked by hand against
  the source.
- **Never commit or push, and never add CI or GitHub workflow files.** The owner handles git and CI.
- Take all public data: every year and every column. OGL-ROU-1.0 is fine. Never ask publishers for data.
- Colours say better or worse against a cited reference, with an icon and words. Red is used only for "worse".
  An indicator with no direction is green above the reference and yellow below. Grey means no data.
- Every new text needs Romanian: the UI through `$localize` area files, the catalog through
  `Localisation/ro/*.json`. A missing translation fails the build.
- Docs protocol (`ai_docs/learning_approach.md`): update the matching ai_docs note, and add an ADR in
  `Documentation/ADR/` for each architectural decision. ADR-0030 is taken by wave 7 (correlation % change); check `Documentation/ADR/` for the next free number.
- Parallel agents: one APFS clone (`cp -cR`) per agent in the scratchpad, plus a read-only base clone taken at
  the same moment. The main session merges them, regenerates the data and runs `./build-test.sh`.

## Current state

- **Milestone 1 is done.** 59 datasets (26 of them ratios) with 442 indicators, of which 14 have a
  better/worse direction. 8 map overlays, 25 sources, 314 MB of published data. A full pipeline run takes
  16 min under a 3 GiB heap cap.
- **Pages:** Dashboard, Explore, God's Eye (fill, overlays, bivariate mode, tiles, self-hosted basemap),
  Datasets (downloads carry their credits), Analytics (compare places, correlation in 2D and 3D) and Data
  operations. The app has English and Romanian builds, keyboard-usable maps and WCAG-checked pages.
- **Known issues:**
  - The data and tile archives are committed to git, and no production host has been chosen. The host must
    answer HTTP Range requests with 206.
  - The country is hard-coded in `ArtifactPublisher.RomaniaCountryInfo` and `RomaniaCatalogContent`.
  - `RawStore` holds whole downloads in memory.
  - A place dossier loads 44–105 MB.
  - There is no dark mode.
  - Two small bugs: a count of 1 reads "1 județe" (use `catalog.levelCount()`), and `formatOverlayDate`
    bypasses `utils/format.ts`.
- **Most work since commit 400c1ae is uncommitted.** That is the owner's choice; leave it.

## The plan (roadmap workstreams)

- **A. Finish open work (wave 7):**
  - K2: put Explore's period and selected place in its URL, with an ADR-0024 amendment for "Map keys" and `?`.
  - Q2: put credits inside the published overlay and observation files.
  - C: correlation extras: log axes; a lag control (r for each lag of k years); % change between two periods,
    computed in the browser and marked as computed (ADR first); bubble size by population.
  - Fix the two small bugs above.
  - Flag the dwelling-stock 2020/2021 break on each value.
  - Pipeline ratios: education spend per pupil, capital and EU-project shares, transfers per capita, density
    per km², health spend per capita.

  Details are in `agent-plan-2026-12-03d.md`, wave B.
- **B. Modular data (wave 8).** Goal: a new TEMPO, Eurostat, ratio or county-series dataset is one JSON spec
  file plus a hand check, with no C# change.
  - B1: move the existing spec records (`TempoLocalitySpec`, `RatioDatasetSpec`, the Eurostat factories,
    `CountySeries`) into `Specs/<country>/<category>/<id>.json`. Each file has a `kind`, a JSON Schema checks
    it at start-up, builders are registered from the files, and the Romanian texts sit inline. This needs a
    new ADR.
  - B2: one shared ingestion chain (tidy rows → `GeoMatcher` → aggregation → declared checks).
  - B3: a country pack in `Countries/RO/`, behind an `ICountryPack` interface.
  - B4: concept keys for indicators (`population.domicile`) and cited reference values.
  - B5: a JSON Schema for the artifact contract, with the TS interfaces generated from it.
  - B6: `--with-dependents`, and `build --changed` driven by each source's last-modified date.
  - B7: a streaming `RawStore`.

  Acceptance: after the move, a full rebuild publishes byte-identical data.
- **C. More data (wave 9, mostly spec files once B lands):**
  - C1: the POP107D age groups and sex per UAT for 1992–2026. Today the builder reads only TOTAL; the `VARSTE`
    and `SEXE` dimensions exist. Also TEMPO GOS108A, GOS116A, GOS109A, GOS104A/105A and GOS103A (metadata not
    checked).
  - C2: census tables 5.29 and 1.06; more Eurostat NUTS 3 tables (codes to verify).
  - C3: the NUTS 2 level (8 development regions; boundaries from HDX adm1, CC BY-IGO) to unlock NUTS 2-only
    Eurostat tables.
  - C4: OSM hospitals, clinics, schools, shops, fuel and EV chargers, plus population-weighted straight-line
    distance to the nearest hospital, from the 1 km grid (ODbL).
  - C5: the ANMCS, CNAS provider and INSP lists.
  - Research track, each needing a decision or ADR first:
    - C6: ANM climate grids (needs a NetCDF reader) and CORINE land cover;
    - C7: ONRC companies (DPIA, company columns only) and election turnout (turnout only);
    - local budgets 2015–2023, searched on the publishers' own sites.
- **D. Interactivity (waves 10–11):**
  - D1: place pages at `/places/<id>`, with global search.
  - D2: per-place artifacts `places/<level>/<id>.json` built by the pipeline. This fixes the heavy dossier.
  - D3: show where a value sits (distribution, percentile, rank among places of similar size).
  - D4: a per-capita toggle.
  - D5: play through time; a change-between-two-periods map.
  - D6: guided map questions.
  - D7: PNG, print and embed exports.
  - D8: freshness and "what's new".
  - D9: an About/methodology page.
  - D10: a dashboard rework.
  - D11: "nearby" points around a clicked place.
  - D12: dark mode.
  - D13: more cited directions.
- **E. Release (wave 12):**
  - a host that answers Range requests with 206;
  - data published as a versioned bundle outside git;
  - a native-speaker review of the Romanian;
  - performance budgets;
  - a scheduled refresh;
  - a check of the IGSU flood package before 2027-02-24.
- **F. Milestone 2 backend,** only when a trigger is scheduled. The roadmap proposes rewording trigger 3: the
  static pipeline already reads 300+ MB sources.

## Owner decisions open (O1–O10)

- O1: Romanian review, and "de" after 20+.
- O2: does a ratio inherit an input's flag?
- O3: should OSM sums get a "lower bound" flag?
- O4: basemap and OSM leftovers (clip margin, stops as tiles, the ODbL line in Analytics CSVs, operator names).
- **O5: dataset spec files (new ADR).**
- O6: browser-computed per-capita and "places like this one".
- **O7: generated data out of git.**
- O8: production host.
- O9: new sources (ONRC, turnout, NetCDF and CORINE tooling).
- O10: reword the Milestone 2 trigger 3.

## Practical gotchas

- `cat` and `ls` are aliased; use `command cat`. In zsh, quote globs such as `--include='*.ts'`.
- Rebuild data with `dotnet run --project src/API/LocatrixApi/Locatrix.Cli -- build --only <id>[,<id>…]`.
  Use `--out <dir>` to try a build without touching the committed data.
- The e2e tests read `src/UI/dist`, so run `npm run build` before `npm run e2e`. Run e2e on an idle machine:
  eight agents at once caused timeouts.
- Read resources with `valueOf(resource)`; `resource.value()` throws in the error state.
- Data files over 5 MiB are split per year (a manifest plus `years/<yyyy>.json`). Views load only the years they
  show.
