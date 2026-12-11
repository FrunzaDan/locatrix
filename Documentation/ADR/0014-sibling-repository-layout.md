# ADR-0014: Repository layout and layering of the sibling repositories

**Status:** Accepted (2026-12-02). Backend folders later reorganised by ADR-0059, web folders by ADR-0062.

## Context
The owner's other repositories share one layout: `src/API/<Name>Api/` (a .NET solution of `Domain`, `BusinessLogic`,
`DataAccess`, `Tests` and a host, with `Directory.Build.props`, `Directory.Packages.props`), `src/UI/` (Angular),
`Documentation/`, `ARCHITECTURE_AND_DESIGN.md`, `ai_docs`. Locatrix used `platform/`, `apps/web/` and `docs/`.

## Decision
Adopt the layout and the layering:
- `platform/` → `src/API/LocatrixApi/`; `Locatrix.Ingestion` split into `Locatrix.BusinessLogic` (pipeline rules,
  `IRawStore`, `IArtifactStore`) and `Locatrix.DataAccess` (`RawStore`, `ArtifactFileStore`). `Locatrix.Cli` is the
  host; the M2 API will be `Locatrix.WebAPI`. `Locatrix.Tests` with architecture tests on project references.
  Central package management.
- `apps/web/` → `src/UI/`; `docs/` → `Documentation/`; `docs/architecture/architecture.md` →
  `ARCHITECTURE_AND_DESIGN.md`.

## Consequences
+ Same paths, project names and scripts in every repository; pipeline I/O behind two interfaces.
+ Published artifacts byte-identical before and after.
− Older ADRs and notes name the paths of their time.
