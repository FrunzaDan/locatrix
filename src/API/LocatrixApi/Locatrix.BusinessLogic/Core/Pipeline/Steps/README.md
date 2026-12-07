# Pipeline steps made from packs and builders (ADR-0059)

The runner (`../PipelineRunner.cs`) makes these steps from the registered country packs and builders, sorts every step
by `PipelinePhase` and runs the phases in order. Each implements `IPipelineStep`; what they share (keep or run by
fingerprint, a throw failing the step only, publishing a dataset, the report entry) is in `../StepExecutor.cs`, and the
run's state (previous build, geographies, boundary levels, datasets, overlays, place files) in `../StepContext.cs`.

| Step | Phase | One per | Not selected (`--only`) |
|---|---|---|---|
| `GeographyStep` | Geography | pack | always runs; a failure stops the build |
| `BoundaryLevelStep` | Boundaries | pack and level | always considered; kept by `BoundaryInputs` |
| `DatasetStep` | Datasets | `IDatasetBuilder` | skipped; its entry is carried over after Derived |
| `OverlayStep` | Overlays | `IOverlayBuilder` | skipped; carried over after Derived |
| `DerivedStep` | Derived | `IDerivedDatasetBuilder` (build order) | skipped unless a dependent; carried over |
| `PlacesStep` | Places | pack (calls the `IPlaceFilesWriter`) | its report step is carried |
| `CatalogTextsStep` | CatalogTexts | run | always runs |

Steps with their own module (`Products/Checks/ChecksStep.cs`, `Products/Links/LinksStep.cs`,
`Countries/RO/Sources/Parliament/RepresentationStep.cs`, `Countries/RO/Sources/Infofer/TimetablesStep.cs`) are
registered as `IPipelineStep` services by their module's `Register` (`Core/Modules`) and use
`StepExecutor.KeepOrRunAsync`. A new step of that kind: implement `IPipelineStep`, register it in its module.
Each step's code hash is its module's (`StepCode.HashOf`: the builder's or step's type gives the module). Map: `ai_docs/modules.md`.
