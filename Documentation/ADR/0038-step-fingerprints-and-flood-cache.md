# ADR-0038: Step fingerprints (unchanged steps are kept) and the flood analysis on disk

**Status:** Accepted (2026-12-04, wave 11a agent K; owner decisions 3 and 4 of the wave plan). Amends ADR-0034 (the
boundary rule becomes every step's rule; `--changed` gets a rule for rarely changing steps) and ADR-0017 (the flood
analysis is cached on disk).

## Context
- A full `build` took 18–20 min although almost nothing changes between two runs: the flood analysis alone 12.5 min
  (966 MB zip, 1.78 M polygons), the protected areas 2 × 65 s, then ~125 datasets, 11 overlays and the place files.
- ADR-0034 already kept a boundary level whose code, geography and source files were unchanged. The owner (2026-12-04):
  **steps run only when something they depend on changed**: source files, spec, input datasets or code; flood zones
  and protected areas change rarely and should not run on every build; the flood analysis is cached under `data/raw`.

## Options
1. Rely on `--changed` (source dates). Rejected alone: it cannot see a code, spec or geography change, and "unknown"
   sources (ArcGIS, census pages, TEMPO queries) run anyway.
2. **A fingerprint per step**, recomputed before the step runs, from what it is made of. Chosen.
3. Code granularity: one hash of all code (any change rebuilds all, ~20 min); a hash per builder file (a helper used by
   a builder but in another file would be missed: a stale skip); **a hash per code group of folders** (chosen: a change
   rebuilds its group once; the groups are chosen so that no step reads code outside its group and the shared part).
4. The flood cache key: a version number bumped by hand (a forgotten bump publishes stale tiles) or **the hash of the
   analysis's own code files** (chosen: automatic; edits to the overlay's notes or the share dataset reuse the cache).

## Decision
- **Fingerprint** (`Pipeline/StepFingerprint`, report `inputs`): SHA-256 of a format tag, `code` (the step's code group),
  `geography` (as for boundaries), `spec` (its spec file's SHA-256, ADR-0031), `datasets` (id → version of the published
  datasets it reads: a derived dataset's inputs; for the place files every catalog dataset's version and status),
  `other` (overlays: the country bbox and the build year; place files: each boundary level's file and step hash) and
  `files` (every raw request: source, URL, body, SHA-256 — the step's own and, new, the requests of an in-process
  result it reused: the flood analysis and the OpenStreetMap extract record them for the steps that share them).
  Recorded when a step publishes (`published`/`partial`) and none of its requests failed without a later success (a 404
  or 410 is the source's answer and does not count); a failed or stale step records none.
- **Code hashes** at compile time: the `LocatrixCodeHashes` MSBuild target hashes every `.cs` file of BusinessLogic,
  Domain and DataAccess, the project files and `Directory.*.props` into `CodeHashes.g.cs` (`Pipeline/StepCode`), plus the
  .NET runtime version at run time. Groups: **shared** (Domain, DataAccess, package versions, and the BusinessLogic
  folders Abstractions, Countries, Geography, Pipeline, Publishing, Sources, Specs, Text, Tiles, the DI file) in every
  group; **builders** = Datasets + Overlays (datasets read overlay sources, overlays use dataset helpers) for source
  datasets and overlays; **derived** = Derived; **places** = Places. Spec and translation JSON are not code (specs are
  per step; the catalog texts run on every build). Boundaries keep their ADR-0034 code version (the assembly MVID).
- **Keep** (plain `build`): a selected step is kept when its previous report entry published, has a fingerprint, the
  previous catalog's files exist, every recorded file is in the raw cache with the same SHA-256 (the cache's recorded
  hash: no download, no re-hashing) and the recomputed hash is equal. A kept step's catalog entry and report entry are
  copied, with `keptSince` (when its files were built) and a `build.unchanged` info; the log says why each step runs
  (`code changed`, `source file changed: …`, `input datasets changed: …`, …). `--force` runs everything (boundaries too);
  `--only` ids always run, their dependents are kept when their inputs' versions did not change; `--changed` runs what
  its probes found (fresh downloads) and the dependents follow the same rule; `--refresh` makes every file "not cached".
- **Catalog**: equal to the file on disk apart from `generatedAt` → the file keeps its bytes (time included); the
  changelog gets no entry for a kept step. `generatedAt` now says when the catalog's content last changed.
- **Rare steps** (`IRareStep`: `ro-flood-zones`, `ro-flood-zone-share`, `ro-protected-areas`, `ro-protected-area-share`):
  kept by the same rule; under `--changed` they are decided by their probed CKAN package alone (their UAT polygon
  queries, which nothing can date, do not make them "unknown"), so a weekly `--changed` downloads the zip again only
  for a new release.
- **Flood analysis on disk** (`IComputeCache`, DataAccess `DiskComputeCache`: `data/raw/_computed/<area>/<key>.bin`,
  written to a temporary file and moved; one entry per area; `--refresh` deletes the area on first use). Key: SHA-256
  of the analysis code (`FloodZoneAnalysis.CodePaths`: FloodZones, Sources, Geography, Countries, Text, Tiles,
  Abstractions, `IssueLog`, Domain/Geography, package versions; the tile properties moved into `FloodZones`), the tile
  spec, the zip's SHA-256 and the geography; the UAT polygon files it read are checked against the raw cache before
  use. Format `FloodResultFile`: every member of the result exactly (doubles as bits, dictionaries in order, outlines
  as WKB). Reuse is reported as `cache.reused` (info) in both flood steps.
- **Timing table**: the CLI's last lines give ran/kept/not-selected counts, the wall time and the 15 slowest steps.
- **Web**: the Data operations page shows "Kept, unchanged since <date>" in the duration column of a kept step.

## Consequences
+ A no-change full build keeps every step: 139 of 141 kept (geography and catalog texts always run), 3.4 s wall
  instead of about 22 min, with the published files byte-identical apart from the build report (wave 11a).
+ A code change rebuilds only its group; the flood analysis is recomputed only when its own code, the zip, the
  geography or the UAT polygons change.
− The report grows from 2.9 to 5.7 MB: every step lists its source files (TEMPO steps hundreds of queries with bodies).
− A change in a shared folder (Pipeline, Publishing, Domain…) rebuilds every step once (with the flood analysis from
  disk); a change in Datasets or Overlays rebuilds every source dataset and overlay once.
− A file changed on disk behind the raw cache's back (its `.json` still giving the old SHA-256) is not seen; `--refresh`
  or `--force` rebuilds. A source that changes behind a cached URL is still only seen by `--changed` or `--refresh`.
− The boundary steps still use the assembly version (ADR-0034), so any BusinessLogic change rebuilds them and the place
  files once (about 30 s).
− The flood source's "valid until" warning is not re-evaluated while the flood steps are kept.

## Amendment (2026-12-04, wave 11 R): the source file lists in a sidecar, `build-inputs.json`
**Context.** With every step's source file list in it, `build-report.json` grew from 2.9 to 5.7 MB. Measured on the
published report (141 steps): `inputs.files` (3,591 files, 2,610 of them TEMPO queries with a body) is about 2.5 of the
5.7 MB; `sources` (each source's date, for `--changed`) about 50 kB; the rest is mostly issues. The web app (Data
operations page, `FreshnessStore`, `utils/whats-new.ts`) reads id, kind, status, times, rows, issues, `keptSince`,
`freshness` and `run`, never `inputs` or `sources`. Owner decision (2026-12-04): the per-step lists move to a sidecar.

**Decision.**
- **`build-inputs.json`** next to the report (`Publishing/PublishedBuildInputs`, record `Domain/Build/BuildInputs.cs`,
  schema `build-inputs.schema.json`): `{schemaVersion: 1, steps: [{id, hash, files}]}`, one entry per step with a
  fingerprint, in the report's order, `hash` = the report entry's `inputs.hash`. No time in it, so a no-change build
  writes the same bytes. Published and committed with the data; the app never fetches it.
- **Only `inputs.files` moves.** `sources` stays (1 % of the size; `--changed` and a reader of the report use it), and
  so do the fingerprint's parts (`hash`, `code`, `geography`, `spec`, `datasets`, `other`, `builtAt`): the report still
  says what each step was made from. `StepInputs.files` becomes optional in the schema (absent in new reports).
- **Writer/reader.** `ArtifactPublisher.PublishReport` writes the sidecar, then the report without the lists.
  `ReadPreviousReport` puts each list back from the entry with the same step id **and** hash, so `StepFingerprint`,
  `BoundaryInputs`, `SourceFreshness` and the runner see the previous report as before.
- **Fallback.** A report written before this amendment carries its lists and is read as it is (its steps are kept;
  the next write moves the lists out). A step whose entry is missing or belongs to another hash (sidecar deleted, not
  committed with the report) has no list, so it runs once ("no source file list recorded"), which writes its entry. A
  sidecar that does not parse stops the build with a message (delete it: every step runs once).

**Consequences.**
+ `build-report.json` from 5,704,820 to 2,943,644 bytes (3,000,257 after a no-change build: the kept steps'
  `build.unchanged` notes); the sidecar 2,682,102 bytes, byte-identical after a no-change build.
− The two files belong together: a report committed without its sidecar costs one rebuild of every step.
− `npm run build` copies it into `dist/` with the rest of the data (2.7 MB the app never fetches).

## Amendment (2026-12-04, wave 12 S): source validity on kept steps

A step whose builder implements `IValidityChecked` (the IGSU flood overlay and dataset) has its validity checked after
the steps on every build, kept or carried over by `--only` too: `ValidityCheck` reads the "valid until" date from the
cached flood analysis (no download, no recompute) and the run's `TimeProvider`, and replaces the step's `source.expiring`
(warning, from 60 days before) or `source.expired` (error, after the date) issue. The step stays kept; an unchanged day
leaves the report's bytes alone. A `--changed` run that builds nothing does not check (it loads no geography).

## Amendment (2026-12-05, audit fix wave): boundary code hash, keep check, validity on `--changed`

- Boundary steps' code version is `StepCode.BoundariesHash` (the shared folders + `Overlays/OverlayTiling.cs`, hashed
  by content and relative path) and the NTS version, no longer the assembly MVID, which embedded the checkout path: the
  same sources in another folder keep the boundaries. Introducing it rebuilt the three levels once (output identical).
- A step is kept only if its published `observations.json` parses whole with the catalog's dataset id and version and
  every yearly file it lists exists (`ArtifactPublisher.PublishedProblem`, ~0.2 s for ~170 MB). Yearly files are not
  read (~1.3 s for 717 MB per build was judged too dear); artifact writes are atomic, and the `PublishedData` test reads
  every file.
- Supersedes the last sentence of the 2026-12-04 amendment: a `--changed` run that builds nothing now runs the validity
  check too, and a check that throws leaves `source.validity-unknown` (warning) on a published step.
