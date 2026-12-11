# Core/Pipeline/Steps: steps made from packs and builders (ADR-0059)

`../PipelineRunner.cs` makes these steps, sorts them by `PipelinePhase` and runs the phases in order. Shared step
logic (keep or run by fingerprint, a throw fails the step only, publishing, report entry) is in `../StepExecutor.cs`;
run state in `../StepContext.cs`.

| Step | Phase | One per | Not selected (`--only`) |
|---|---|---|---|
| `GeographyStep` | Geography | pack | always runs; a failure stops the build |
| `BoundaryLevelStep` | Boundaries | pack and level | always considered; kept by `BoundaryInputs` |
| `DatasetStep` | Datasets | `IDatasetBuilder` | skipped; entry carried over after Derived |
| `OverlayStep` | Overlays | `IOverlayBuilder` | skipped; carried over after Derived |
| `DerivedStep` | Derived | `IDerivedDatasetBuilder` | skipped unless a dependent; carried over |
| `PlacesStep` | Places | pack (`IPlaceFilesWriter`) | report entry carried |
| `CatalogTextsStep` | CatalogTexts | run | always runs |

Module steps (`ChecksStep`, `LinksStep`, `RepresentationStep`, `TimetablesStep`, ...) are `IPipelineStep` services
registered by their module and use `StepExecutor.KeepOrRunAsync`. Each step's code hash is its module's
(`StepCode.HashOf`).
