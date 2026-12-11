# ADR-0059: Pipeline modules (vertical slices), a country-neutral core and executable boundaries

**Status:** Accepted (owner, 2026-12-06: folders plus architecture tests, not more projects). Amends ADR-0014, ADR-0032
and ADR-0038.

## Context
- Builders sat in two flat folders (`Datasets/`, `Overlays/`); one publisher's code was spread over five places;
  registration was by hand in shared files where parallel agents collided; one builder edit reran every source step;
  64 generic files named Romania. A project per module was rejected (more builds on an 8 GB machine, more plumbing).

## Decision
- `Locatrix.BusinessLogic/` layout: `Core/` (pipeline, steps, publishing, geography, specs, checks, tiles, text,
  localisation; names no provider or country), `Sources/<Provider>/` (any country: Eurostat, GISCO, OSM, GTFS, …),
  `Products/` (steps over published artifacts: ratios, point counts, places, links, twins, content),
  `Countries/<CC>/` (the pack and its own publishers under `Sources/<Publisher>/`). Tests mirror the folders. Paths in
  ADRs before this one name the old folders; module READMEs and `ai_docs/modules.md` give the current place.
- One provider = one folder with a `README.md` (≤ 40 lines: what, licence, ids, defects, how to add).
- `IPipelineModule` (`Name`, `Folder`, `Uses`, `Kinds`, `Register`) and `PipelineModules.All`, one sorted line per
  module; no reflection. Steps are `IPipelineStep` run by a `StepExecutor`; `PipelineRunner` orders phases only.
- A step's code hash = shared code + its module + the modules it `Uses` (`StepCode.HashOf`).
- Rules as tests (`Locatrix.Tests/Architecture`): `CountryNeutralityTests`, `FileSizeTests` (≤ 600 lines),
  `ModuleBoundaryTests` (namespace = folder; Core uses no module; a module uses only those it declares). Each is a
  ratchet: the offender list may only shrink.

## Consequences
- Adding a source is a folder plus one line. Every structural step published byte-identical artifacts. Steps inside
  a phase run in module order.

## Amendment (wave 20, 2026-12-06)
- `Core/` uses no module: the allow-lists are empty. Core defines seams that modules implement:
  `IDerivedDatasetBuilder`, `IOverlayCountBuilder`, `IPlaceFilesWriter`, `LinkControlRef`/`LinkFamily`, and
  `IPipelineModule.CheckInputs` / `SpecSources`. Checked: the same bytes published before and after.
