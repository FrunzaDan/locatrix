# ADR-0014: Repository layout and layering of the sibling repositories

**Status:** Accepted (2026-12-02). Changes where code lives, not what it does; refines ADR-0001/0002 (the
pipeline's projects) and the M2 target in ARCHITECTURE_AND_DESIGN.md §8.

## Context
The owner keeps several repositories with one shared layout (customer-management-system,
imalo-education-webapp, local-network-discovery): `src/API/<Name>Api/` (a .NET solution of `Domain`,
`BusinessLogic`, `DataAccess`, `Tests` and a host project, with `Directory.Build.props`,
`Directory.Packages.props` and `.editorconfig` beside the `.slnx`), `src/UI/` (Angular, with `components/`,
`services/`, `interfaces/`, `utils/`, `constants/`, `testing/`), `Documentation/`, `ARCHITECTURE_AND_DESIGN.md`,
a fixed set of `ai_docs` notes and a root `.vscode/`. Locatrix used `platform/` (Domain, Ingestion, Cli),
`apps/web/` (core/data-access/domain/features/shared) and `docs/`, so moving between the repositories meant
relearning where things are.

## Options
1. Keep Locatrix's own layout. No churn, but it stays the odd one out.
2. Move folders only. Same paths as the siblings, but one large `Ingestion` project with no layer boundary.
3. Move folders and adopt the siblings' layering too.

## Decision
Option 3.
- `platform/` → `src/API/LocatrixApi/`; `Locatrix.Ingestion` is split into `Locatrix.BusinessLogic` (all
  pipeline rules, plus `Abstractions/IRawStore` and `IArtifactStore`) and `Locatrix.DataAccess` (`RawStore`:
  HTTP and the download cache; `ArtifactFileStore`: the publish folder). DataAccess references BusinessLogic,
  as in the siblings. Builder registration moves from `Program.cs` to `AddBusinessLogic()`.
- `Locatrix.Cli` stays the host: there is no HTTP API yet, so it is not called `WebAPI`. The M2 API will be
  `Locatrix.WebAPI` in the same solution, and PostGIS persistence goes into `Locatrix.DataAccess`.
- `Locatrix.Ingestion.Tests` → `Locatrix.Tests`, one folder per area; `Architecture/LayerTests.cs` checks the
  project references (reflection, no new package).
- Central package management (`Directory.Packages.props`); versions unchanged.
- `apps/web/` → `src/UI/`, regrouped into `components/<name>/<name>.component.{ts,html,scss}` (inline templates
  and styles moved to files, classes named `…Component`), `services/` (data source and stores),
  `interfaces/` (artifact contract), `utils/` (pure functions, including the former `domain/analytics`),
  `constants/`. The `lx` selector prefix and SCSS stay.
- `docs/` → `Documentation/` (`ADR/`, `Research/`, `Roadmap/`, `Project_Overview.md`, `Domain_Model.md` (merged into `ARCHITECTURE_AND_DESIGN.md` §6 on 2026-12-05));
  `docs/architecture/architecture.md` → `ARCHITECTURE_AND_DESIGN.md`.

## Consequences
+ The same paths, project names and scripts in every repository.
+ The pipeline's I/O sits behind two interfaces, so tests and the M2 API can swap it.
+ The published artifacts are byte-identical before and after (checked by running the pipeline on both).
− Paths in older ADRs and research notes describe the layout of their time (`platform/`, `apps/web/`,
  `features/`, `shared/ui`, `domain/`); this ADR is the map to the new locations.
− `GeoPackageReader` (Microsoft.Data.Sqlite) stays in BusinessLogic: it parses a downloaded file, like
  `XlsxReader`, rather than accessing a database of ours.
