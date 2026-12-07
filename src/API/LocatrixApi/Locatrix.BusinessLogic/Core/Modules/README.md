# Pipeline modules (ADR-0059)

A module is a folder of `Locatrix.BusinessLogic` with one class implementing `IPipelineModule`: a provider
(`Sources/<P>/`), a country's publisher (`Countries/<CC>/Sources/<P>/`), a product (`Products/<P>/`) or a country
pack (`Countries/<CC>/`). `PipelineModules.All` lists them, one sorted line each; the DI file calls `Register` on each.

| Member | What |
|---|---|
| `Name` | the class name without "Module" |
| `Folder` | its folder, equal to its namespace; it owns subfolders that are not modules themselves |
| `Uses` | folders of the other modules whose code its steps run (kept minimal and true) |
| `Kinds` | its spec kinds; `SpecKindRegistry.All` is every module's, sorted |
| `Register` | kind builders (`SpecKindRegistry.AddBuilders`), other builders, sources, steps; Core seams it fills |
| `CheckInputs` | optional: checks its specs against what the pipeline can build, at start-up (ratios) |
| `SpecSources` | optional: sources declared in its spec files, listed by `SourceRegistry.All` (GTFS feeds) |

## Adding a source
1. A folder with its builders and `<id>.source.json` files, namespace = folder.
2. `<Name>Module.cs` in it; `Uses` lists every other module folder its files use (not the packs' shared ones).
3. One line in `PipelineModules.All`.

## Code hash (ADR-0038, per module)
`Core/Pipeline/StepCode`: a step's hash covers the shared code (`Core/`, Domain, DataAccess, props, project file, DI
file, the country packs' own code and the modules a pack uses) plus its module and the modules it uses, followed
through. The step finds its module from its builder's or its own type. `PipelineModules.cs` is not hashed: a new
line rebuilds nothing else.

## Rules (`Locatrix.Tests/Architecture/ModuleBoundaryTests`)
Namespaces follow folders; `Core/` uses no module (empty ratchet lists since wave 20: Core defines the seams, such as
`IDerivedDatasetBuilder`, `IOverlayCountBuilder`, `IPlaceFilesWriter`, the link records, and modules implement them); a
module uses only the modules in its `Uses`; every module folder and every registered builder belongs to a listed module.
