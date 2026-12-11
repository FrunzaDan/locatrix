# Pipeline (.NET)

## What it is

The console pipeline in `src/API/LocatrixApi/` (no HTTP API until M2) that builds and publishes every dataset,
boundary level and overlay. Layers Domain ← BusinessLogic ← DataAccess ← Cli (ADR-0014, tested in `Architecture/`).

## Key files / paths

- `Locatrix.Domain/`: artifact records → schemas and TS ([artifact-contract](artifact-contract.md)).
- `Locatrix.BusinessLogic/`: `Core/` (engine), `Sources/`, `Products/`, `Countries/<CC>/` ([modules](modules.md)).
  `Core/` holds `Abstractions/` (`IRawStore`, `IArtifactStore`, `IComputeCache`), `Formats/` (CSV, XLSX, XLS, ODS,
  GeoPackage, FileGdb, Shapefile), `Geography/`, `Localisation/`, `Overlays/`, `Pipeline/`, `Publishing/`, `Sources/`,
  `Specs/`, `Text/`, `Tiles/` (own MVT/PMTiles writer, ADR-0016).
- `Core/Publishing/ArtifactPublisher`: the facade steps call; one concern per class behind it (`DatasetPublisher`,
  `OverlayPublisher`, `CatalogPublisher`, `PublishedCredits`, `PublishedChangelog`, `KeptDatasetCheck`, …).
- `Locatrix.DataAccess/`: `Raw/RawStore` (streams to disk, `RawRequestLog`), `Remote/HttpRemoteFiles`,
  `Artifacts/ArtifactFileStore` (temp file + move: never half a file). `Locatrix.Cli/Program.cs`: arguments, DI, run.

## How it works

- Every step is an `IPipelineStep` (`Id`, `Phase`, `DependsOn`, `ExecuteAsync(StepContext)`); `PipelinePhase` is the
  order: Geography, Boundaries, Datasets, Overlays, Derived (ratios, point counts), Places, Checks, Links (+ twins,
  search index), Representation, Timetables (+ transit), Content, CatalogTexts (also checks
  `Core/Localisation/unit-forms.json`: `unit-forms.unknown`, `.mismatch`, `.ambiguous` warnings, a count info line).
  `PipelineRunner` resolves the selection and writes report and catalog; `StepExecutor` keeps or runs by fingerprint.
- A throw fails only that step (`build.failed`; a dataset stays stale); the run still writes report and catalog.
  Non-finite values are dropped (`observation.non-finite`); no rows is `build.empty`.
- Kept steps (ADR-0038): `StepFingerprint` = code hash + geography + spec hash + input dataset versions + source file
  SHAs. Code hashes are compiled in (`CodeHashes.g.cs`, ignoring blank lines and whole-line `//` comments, ADR-0071).
  A kept dataset's `observations.json` must still parse with the catalog's id and version.
- Selection (ADR-0034): `StepSelection` adds dependents from `InputDatasetIds`; `SourceFreshness` drives `--changed`;
  `IRareStep` (floods, protected areas) are probed by package. CLI options: [build-and-run](build-and-run.md).
- Validity: `IValidityChecked` builders (IGSU floods) get `source.expiring` (60 days before) / `source.expired` on every
  build, kept steps too. `OverlaySkippedException` publishes an empty overlay with an info issue.
- Compute caches (ADR-0071): `data/raw/_computed/<area>/<key>.bin`, keyed by `StepCode.AnalysisHash` (hand-bumped
  `AnalysisVersion` + own files + package versions) + inputs; golden tests pin results; `--refresh` clears them.
- `RunMemo<T>` parses the full-resolution UAT polygons once per run and lets go under memory pressure.

## See also

Adding data: [pipeline-specs](pipeline-specs.md), [spec-kinds](spec-kinds.md). Place files: [place-files](place-files.md).
Matching and tiles: [geography](geography.md). Published files: [database](database.md).
