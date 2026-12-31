# Pipeline (.NET)

Read when: you change the pipeline's layers, steps, or what a build keeps and reruns.
Last verified: 2026-12-25, 1c49b69d

## What it is

The console pipeline in `src/API/LocatrixApi/` (no HTTP API until M2) that builds and publishes every dataset,
boundary level and overlay. Layers Domain ← BusinessLogic ← DataAccess ← Cli (ADR-0014, tested in `Architecture/`).

## Key files / paths

- `Locatrix.Domain/`: artifact records → schemas and TS ([artifact-contract](artifact-contract.md)).
- `Locatrix.BusinessLogic/`: `Core/` (engine), `Sources/`, `Products/`, `Countries/<CC>/` ([modules](modules.md)).
  `Core/` holds `Abstractions/` (`IRawStore`, `IArtifactStore`, `IComputeCache`), `Formats/` (CSV, XLSX, XLS, ODS,
  GeoPackage, FileGdb, Shapefile; CSV, XLSX, XLS (`BiffValidator`) and ODS readers throw a `RawFormatException :
  FormatException` naming the position and, on an exact match, the raw file, so the dataset fails and stays stale;
  GTFS: only that feed; `SeapContractsReader` streams XLS unvalidated), `Geography/`, `Localisation/`, `Overlays/`, `Pipeline/`, `Publishing/`, `Sources/`,
  `Specs/`, `Text/`, `Tiles/` (own MVT/PMTiles writer, ADR-0016).
- `Core/Publishing/ArtifactPublisher`: the facade steps call; one concern per class behind it (`DatasetPublisher`,
  `OverlayPublisher`, `CatalogPublisher`, `PublishedCredits`, `PublishedChangelog`, `KeptDatasetCheck`, …).
- `Locatrix.DataAccess/`: `Raw/RawStore` (streams to disk, `RawRequestLog`; `CachedCopy`), `Remote/HttpRemoteFiles`,
  `Artifacts/ArtifactFileStore` (temp file + move: never half a file). `Locatrix.Cli/Program.cs`: arguments, DI, run.

## How it works

- Every step is an `IPipelineStep` (`Id`, `Phase`, `DependsOn`, `ExecuteAsync(StepContext)`); `PipelinePhase` is the
  order: Geography, Boundaries, Datasets, Overlays, Derived (ratios, point counts), Places, Checks, Links (+ twins, peers,
  search index), Representation, Timetables (+ `timetable-tracks`, ADR-0110; transit), Content, CatalogTexts (also checks
  `Core/Localisation/unit-forms.json`: `unit-forms.unknown`, `.mismatch`, `.ambiguous` warnings, a count info line).
  `PipelineRunner` resolves the selection and writes report and catalog; `StepExecutor` keeps or runs by fingerprint.
- A throw fails only that step (`build.failed`; a dataset stays stale); the run still writes report and catalog.
  Non-finite values are dropped (`observation.non-finite`); no rows is `build.empty`.
- A dataset's version is the hash of its rows as JSON text (`ArtifactVersion.ContentHash`): another number or text format there gives
  every dataset a new version.
- An entry whose builder is gone stays published; to take one back, name it in `ICountryPack.WithdrawnIds` (ADR-0102).
- Kept steps (ADR-0038): `StepFingerprint` = code hash + geography + spec hash + input datasets
  (`DatasetPart`, derived steps too: version, status, indicator definitions, flag meanings, category, licence, so a
  changed direction or a flag that becomes a coverage gap reruns the readers; no counts or dates. A point count uses
  `OverlayPart`: version, status, year read, commercial use) + source file SHAs. Code hashes are compiled in (`CodeHashes.g.cs`, ignoring blank lines and whole-line `//` comments, ADR-0071).
  An `ICountryFileBuilder` also fingerprints the country file it reads and depends on the step that writes it.
  A kept dataset's `observations.json` must still parse with the catalog's id and version. Every published file is
  recorded with its SHA-256 in `build-inputs.json` (`outputs`); a kept step re-hashes them (`PartHasher`) and runs when
  one is missing or changed (a changed one is deleted first; info `build.part-changed`).
  Boundary levels too (`BoundaryInputs`): GeoJSON, tiles and bounds; place files and clusters record a level's
  published version, so a level rebuilt into the same bytes keeps them. `gaps-series` works per dataset too
  (`gaps/<CC>/.state.json`; report `gaps-series.mode`). `logos` records its fingerprint even when a
  fetch failed (the failed URL is no recorded source; retried by `--refresh` or a changed input).
- Selection (ADR-0034): `StepSelection` adds dependents from `InputDatasetIds`; `SourceFreshness` drives `--changed`,
  plus `CodeChanges` (a step whose recorded code hash is not `IPipelineStep.CodeHash`, reason printed with its module);
  `IRareStep` (floods, protected areas) are probed by package. CLI options: [build-and-run](../workflows/build-and-run.md).
- Validity: `IValidityChecked` builders (IGSU floods) get `source.expiring` (60 days before) / `source.expired` on every
  build, kept steps too. `OverlaySkippedException` publishes an empty overlay with an info issue.
- Large `.xls`: `BiffValidator.Validate(path)` checks a file from disk (sector by sector, ~4 MB) before it is
  streamed (SEAP). Tiles: a polygon under ~1 px (`VectorTiler.DotUnits`) is written as one point feature.
- The report (`BuildReportFiles`) moves a step's issues to `build-report/<id>.json` above 10 (`PublishedBuildIssues`);
  reading puts them back; an unreadable list is warned `build.issues-unreadable` and its step runs again.

## See also

What is asked again and what is cached: [pipeline-refresh](pipeline-refresh.md). Adding data: [pipeline-specs](pipeline-specs.md), [spec-kinds](spec-kinds.md). Place files: [place-files](place-files.md).
Matching and tiles: [geography](geography.md). Published files: [database](database.md).
