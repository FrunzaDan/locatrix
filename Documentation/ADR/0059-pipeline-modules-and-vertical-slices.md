# ADR-0059: Pipeline modules (vertical slices), a country-neutral core and executable boundaries

**Status:** Accepted (owner, 2026-12-06: folders plus architecture tests, not more projects).

## Decision
- `Locatrix.BusinessLogic/` layout: `Core/` (pipeline, steps, publishing, geography, specs, checks, tiles, text,
  localisation; names no provider or country), `Sources/<Provider>/` (any country: Eurostat, GISCO, OSM, GTFS, …),
  `Products/` (steps over published artifacts: ratios, point counts, places, links, twins, content),
  `Countries/<CC>/` (the pack and its own publishers under `Sources/<Publisher>/`). Tests mirror the folders. Module
  READMEs and `ai_docs/pipeline/modules.md` give the current place of each module.
- One provider = one folder with a `README.md` (≤ 40 lines: what, licence, ids, defects, how to add).
- `IPipelineModule` (`Name`, `Folder`, `Uses`, `Kinds`, `Register`) and `PipelineModules.All`, one sorted line per
  module; no reflection. Steps are `IPipelineStep` run by a `StepExecutor`; `PipelineRunner` orders phases only.
- A step's code hash = shared code + its module + the modules it `Uses` (`StepCode.HashOf`).
- `Core/` uses no module. Core defines seams that modules implement (`IDerivedDatasetBuilder`, `IOverlayCountBuilder`,
  `IPlaceFilesWriter`, `LinkControlRef`/`LinkFamily`, `IPipelineModule.CheckInputs` / `SpecSources`).
- Rules as tests (`Locatrix.Tests/Architecture`): `CountryNeutralityTests`, `FileSizeTests` (≤ 600 lines),
  `ModuleBoundaryTests` (namespace = folder; Core uses no module; a module uses only those it declares). Each is a
  ratchet: the offender list may only shrink.
