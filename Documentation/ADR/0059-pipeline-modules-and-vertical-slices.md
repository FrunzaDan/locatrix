# ADR-0059: Pipeline modules (vertical slices), a country-neutral core and executable boundaries

**Status:** Accepted (owner, 2026-12-06: folders plus architecture tests, not more projects). Amends ADR-0014 (layout
inside `Locatrix.BusinessLogic`), ADR-0032 (what a country pack owns) and ADR-0038 (code groups per module).

## Context
- 49 dataset builders, 15 overlay builders and their helpers sit in two flat folders (`Datasets/` 67 files, 21k lines;
  `Overlays/` 30). Everything about one publisher (client, parsers, builders, licence, defects) is spread over
  `Datasets/`, `Sources/`, `SourceRegistry.cs`, the DI file and `ai_docs/pipeline-sources-*.md`.
- Registration is by hand in two shared files with ~45 "wave NN" anchors; parallel agents collide there.
- `StepCode` hashes `Datasets/` and `Overlays/` as one group: editing one builder reruns every source step.
- 64 generic files still name Romania (`Countries.RO` usings, SIRUTA, "RO"); `PipelineRunner` (920 lines) has no step
  abstraction; 18 files are over 600 lines.

## Options
1. Keep the flat folders, document better. 2. **Folders as modules inside the four projects (Core, provider modules,
   products, country packs), boundaries enforced by source-scanning architecture tests.** 3. A project per module
   (`Locatrix.Core`, `Locatrix.Countries.RO`, …): the compiler enforces boundaries, but more projects to build on an
   8 GB machine (`-m:1`), more plumbing, and the sibling-repo layout (ADR-0014) changes.

## Decision
- Option 2. Target layout of `Locatrix.BusinessLogic/`: `Core/` (abstractions, pipeline and steps, publishing,
  geography matching, specs engine, checks, tiles, text, localisation; names no provider and no country),
  `Sources/<Provider>/` (providers any country can use: Eurostat, GISCO, OSM, GTFS, USGS, FIRMS, Wikidata, CKAN client,
  tabular kinds), `Products/` (steps built from published artifacts: ratios, point counts, places, links, catalog
  texts), `Countries/<CC>/` (the pack: geography, its own publishers under `Sources/<Provider>/`, specs, content,
  translations).
- One provider = one folder: module class, client, parsers, builders, source descriptors, a `README.md` (≤ 40 lines:
  what, licence, kinds or ids, defects, how to add). Tests mirror the folders.
- `IPipelineModule` (`Register(services, specs)`, its folder for the code hash) and `PipelineModules.All`: one sorted
  line per module; the DI file keeps only core services and the module loop. No reflection scanning.
- Steps: `IPipelineStep` + a `StepExecutor` (keep or run, try, publish, issues); `PipelineRunner` orders phases only.
- A step's code hash = Core + its own module folder (ADR-0038 amendment).
- Rules as tests (`Locatrix.Tests/Architecture`): `CountryNeutralityTests` (no `Countries.<CC>`, SIRUTA, Romania or
  "RO" outside `Countries/`), `FileSizeTests` (≤ 600 lines), later `ModuleBoundaryTests` (Core uses no module; modules
  do not use each other). Each starts as a ratchet: today's offenders are listed, the list may only shrink.

## Consequences
- Adding a source is adding a folder plus one line; agents own folders, so merges stop colliding.
- A one-time move of most backend files (renames; done separately from edits so history follows) and a full rebuild
  once (code hashes change). Every structural step must publish byte-identical artifacts (same versions).
- `ai_docs/pipeline-sources-*.md` become short indexes pointing to module READMEs; `ai_docs/modules.md` maps modules.

## Done (waves M1 and M2, 2026-12-06)
- The move: `Core/`, `Sources/<Provider>/`, `Products/` and `Countries/RO/{Geography,Text,Sources/<Publisher>}/`;
  namespaces follow folders, and tests mirror them. Paths written in ADRs before this one name the old folders
  (`Datasets/`, `Overlays/`, `Derived/`, `Places/`, `Analytics/`, `Pipeline/`, `Publishing/`, …); the module READMEs
  and `ai_docs/modules.md` give the current place.
- `Core/Modules/IPipelineModule` (`Name`, `Folder`, `Uses`, `Kinds`, `Register`) and `PipelineModules.All`, 37 modules;
  the country pack is a module too, and its code is shared. The DI file went from 220 to 51 lines. Spec kinds come
  from the modules.
- The code hash is per module: shared code + the module + the modules it `Uses` (`StepCode.HashOf`).
  `PipelineModules.cs` itself is not hashed.
- `ModuleBoundaryTests`: the namespace is the folder; `Core/` uses no module (allow-list: the `Products/` contracts,
  the pack's link records, the GTFS feed list); a module uses only the modules it declares.
  `CountryNeutralityTests`: the allow-list is empty (phase 3, ADR-0032 amendment).
- Known difference: steps inside a phase run in module order, not in the old registration order; the published data
  is the same.

## Amendment (wave 20, 2026-12-06)
- `Core/` uses no module now: the `ModuleBoundaryTests` allow-lists `CoreUsesToday` (9 entries) and
  `UndeclaredUsesToday` (1) are empty and stay as ratchets. Core defines the seams and the modules implement them:
  - `Core/Pipeline/IDerivedDatasetBuilder` (with `PublishedDataset`) and `IOverlayCountBuilder` (with
    `PublishedOverlay`; the builder reads its overlay through `ReadFeatures`), implemented by `Products/Ratios` and
    `Products/PointCounts`;
  - `Core/Pipeline/IPlaceFilesWriter` (with `PlaceFilesInput`, `PlaceFilesResult`, `PlaceFilesMode`): the places step
    calls the writer `Products/Places` registers; its code hash is the writer's module's, as before;
  - `Core/Countries/LinkControlRef` and `LinkFamily`: the records a pack returns, read by `Products/Links`;
  - `IPipelineModule.CheckInputs` (start-up checks of a module's specs; `RatioInputCheck` moved to `Products/Ratios`)
    and `IPipelineModule.SpecSources` (sources declared in spec files; `SourceRegistry.All` lists the GTFS feeds through
    `GtfsModule`). Both default to nothing.
- `PointCounts` no longer uses `Products/Ratios` (`Uses` is `Sources/Osm`). Registration is still one line per module.
- Checked: `build --only ro-population-density,ro-wikidata-monuments-count,links,places` publishes the same bytes as
  before; only the build report, `build-inputs.json` and the place files' `.state.json` change (code hashes, timings).
