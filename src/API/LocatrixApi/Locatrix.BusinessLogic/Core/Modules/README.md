# Core/Modules: pipeline modules (ADR-0059)

A module is a folder with one `IPipelineModule` class: a provider (`Sources/<P>/`), a country publisher
(`Countries/<CC>/Sources/<P>/`), a product (`Products/<P>/`) or a country pack (`Countries/<CC>/`).
`PipelineModules.All` lists them, one sorted line each.

| Member | What |
|---|---|
| `Name`, `Folder` | class name without "Module"; its folder (= namespace), owning non-module subfolders |
| `Uses` | other module folders whose code its steps run (minimal and true) |
| `Kinds` | its spec kinds (`SpecKindRegistry.All` collects them) |
| `Register` | builders, sources, steps, and the Core seams it fills |
| `CheckInputs`, `SpecSources` | optional: start-up spec checks (ratios); sources declared in spec files (GTFS) |

Code hash (ADR-0038): `Core/Pipeline/StepCode` hashes the shared code (`Core/`, Domain, DataAccess, project and DI
files, the packs and what they use) plus the step's module and its `Uses`, followed through. `PipelineModules.cs` is
not hashed.

Rules (`Locatrix.Tests/Architecture/ModuleBoundaryTests`): namespaces follow folders; `Core/` uses no module; a module
uses only its `Uses`; every module folder and registered builder belongs to a listed module. How to add one:
[modules](../../../../../../ai_docs/modules.md).
