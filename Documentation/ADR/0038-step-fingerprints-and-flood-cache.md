# ADR-0038: Step fingerprints (unchanged steps are kept) and the flood analysis on disk

**Status:** Accepted (2026-12-04; owner decisions 3 and 4 of the wave plan). Amends ADR-0034 and ADR-0017. Code hashes
per module since ADR-0059; cache keys refined by ADR-0071.

## Context
A full build took 18–20 min although almost nothing changes (flood analysis alone 12.5 min). Owner: steps run only
when something they depend on changed (source files, spec, input datasets, code); the flood analysis is cached under
`data/raw`. `--changed` alone cannot see code, spec or geography changes.

## Decision
- **Fingerprint** per step (report `inputs`): SHA-256 of `code` (its code group), `geography`, `spec`, `datasets`
  (input versions), `other`, and `files` (every raw request and its SHA-256, including reused in-process results).
  Recorded only when the step published and no request failed.
- **Code hashes** at compile time (`LocatrixCodeHashes` MSBuild target → `CodeHashes.g.cs`), per code group plus a
  shared part.
- **Keep** (plain `build`): a step is kept when its previous entry published, its files exist, every recorded file is
  in the raw cache with the same SHA-256 and the fingerprint is equal; reported with `keptSince` and `build.unchanged`.
  `--force` runs all; `--only` ids always run; `--refresh` makes every file "not cached".
- **Catalog** keeps its bytes when only `generatedAt` would change.
- **Rare steps** (`IRareStep`: flood zones and protected areas) under `--changed` are decided by their CKAN package.
- **Flood analysis on disk** (`IComputeCache`, `data/raw/_computed/<area>/<key>.bin`), keyed by the analysis code,
  tile spec, zip SHA-256 and geography (`cache.reused`).

## Consequences
+ A no-change full build kept 139 of 141 steps: 3.4 s instead of ~22 min, byte-identical.
− A change in a shared folder rebuilds every step once. A file changed behind the raw cache's back is not seen
  (`--refresh` or `--force`).

## Amendments
- **2026-12-04, wave 11, sidecar.** Per-step source file lists move to `build-inputs.json` (`{schemaVersion, steps:
  [{id, hash, files}]}`), committed with the data; the report went from 5.7 MB to 2.9 MB. A report without its
  sidecar costs one rebuild of every step.
- **2026-12-04, wave 12, source validity on kept steps.** Steps implementing `IValidityChecked` (IGSU flood) get
  `source.expiring` (60 days before) or `source.expired` checked every build, kept or not.
- **2026-12-05, audit fix.** Boundary code version is `StepCode.BoundariesHash` (content-based, not the assembly MVID).
  A step is kept only if its `observations.json` parses with the catalog's id and version and its yearly files exist.
  A `--changed` run that builds nothing also runs the validity check (`source.validity-unknown` if it throws).
