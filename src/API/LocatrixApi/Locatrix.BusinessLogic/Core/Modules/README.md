# Core/Modules: pipeline modules (ADR-0059)

A module is a folder with one `IPipelineModule` class: a provider (`Sources/<P>/`), a country publisher
(`Countries/<CC>/Sources/<P>/`), a product (`Products/<P>/`) or a country pack (`Countries/<CC>/`).
`PipelineModules.All` lists them, one sorted line each.

Code hash (ADR-0038): `Core/Pipeline/StepCode` hashes the shared code plus the step's module and its `Uses`.

Rules (`Locatrix.Tests/Architecture/ModuleBoundaryTests`): namespaces follow folders; `Core/` uses no module; a module
uses only its `Uses`; every module folder and registered builder belongs to a listed module. How to add one:
[modules](../../../../../../ai_docs/pipeline/modules.md).
