# ADR-0071: Build speed: compute caches keyed by what they compute, `--keep`, comment-insensitive code hashes

**Status:** Proposed (wave 22, 2026-12-07; owner: "find a solution not to build the whole thing … or jump over some
steps (for example the floods, etc), it just takes too long"; plan questions 1–4 assumed). Amends ADR-0038 (keeping
unchanged steps) and ADR-0068 (the climate cache).

## Context
- Wave 21's full build took 1,344 s; the flood analysis alone 751 s (56 %). Its disk-cache key hashes 21 paths, among
  them whole `Core/` folders, all of `Directory.Packages.props` and the project file, so it was recomputed twice in one
  wave for changes that cannot change its result (issue texts in `Core/Geography/`, a new package line).
- Every step reruns when anything in `StepCode.Shared` changes (`Core/`, the contract, the stores, package versions),
  comments included; waves edit doc comments often.
- There is no way to keep a step whose fingerprint changed, even for a local check where its output does not matter.

## Options
1. **Key expensive compute caches by an analysis version, their own files and the packages they use**, guarded by a
   golden-output test; **`build --keep <ids>`** for dev loops; **code hashes that ignore whole-line comments and blank
   lines**.
2. Narrower folder lists only: still recomputes on unrelated edits in the listed folders.
3. Per-step reachability hashing of the compiled code (IL analysis): precise, but a new package and a large change.
4. Leave it.

## Decision
- Option 1; option 3 only if 1 is not enough (measured at the end of wave 22).
- **Compute caches** (flood analysis, climate reduction): key = `AnalysisVersion` (an integer constant beside the
  analysis, bumped by hand when its result may change) + the analysis's own files + the versions of the packages it
  uses (read from `Directory.Packages.props` by name) + its inputs (SHA-256) + geography where used. A golden test runs
  the analysis on a small real fixture and pins the result's hash: a change that alters the result fails until the
  version (and the pinned hash) are updated in the same change.
- **`build --keep <ids>`:** the named steps keep their published output whatever changed (code, spec, inputs); the
  step gets the warning `build.kept-by-request`; its dependents see it as unchanged. Refused with `--force` and for an
  id also given to `--only`. `tools/data/pack.sh` refuses a build report with that warning: a release is a real build.
- **Code hashes** (`StepCode`): C# files are hashed without lines whose trimmed text starts with `//` and without blank
  lines. Trailing comments still count (no tokenizer). Other file types are hashed as they are.

## Consequences
- A flood recompute happens when the flood code, its packages, its input or the geography change, or by `--refresh`.
- Forgetting to bump `AnalysisVersion` is caught by the golden test, not at run time.
- `--keep` builds are for local work only; the report says which steps were kept and why.

## As built (wave 22, agent P, 2026-12-07)
- **Code hashes:** the `LocatrixCodeHash` inline MSBuild task (RoslynCodeTaskFactory, no package) in the BusinessLogic
  project file replaces `GetFileHash`: `.cs` files without blank lines and lines whose trimmed text starts with `//`;
  other files byte for byte. `Core/Pipeline/StepCodeText` is the same rule in C#; a test hashes all 423 files with it and
  compares them with the compiled-in hashes. Known blind spot: a line starting with `//` inside a multi-line string literal.
  `CodeHashes.g.cs` also lists `@(PackageVersion)` by name (`StepCode.Packages`). A comment-only edit leaves
  `CodeHashes.g.cs` byte-identical, so no step reruns.
- **Compute caches:** `StepCode.AnalysisHash(version, paths, packages)` = version + own files + named package versions +
  runtime major.minor; a path that covers no file or an unknown package throws. Flood: `FloodZoneAnalysis.AnalysisVersion`
  (1), `CodePaths` = six Igsu files + `Core/Formats/FileGdb/` + `Core/Tiles/MvtEncoder.cs`, `TileMath.cs`, packages
  NetTopologySuite; plus tile spec, zip SHA-256, geography hash. The UAT polygons are keyed by their own hash (id + WKB),
  stored beside the analysis in `flood-analysis-polygons/` and compared on reuse, so the code that reads them is not in the
  key. Climate: `ClimateGridReader.AnalysisVersion` (1), reader + cell table + reduction + `Core/Geography/LowestLevelLocator.cs`
  (it gives a cell its UAT; before, it was not in the key), NetTopologySuite + PureHDF; inputs as before (file SHA, grid
  signature, polygons hash). `ClimateUatBuilder` changed one line (its `CodeHash`).
- **Golden tests:** `FloodGoldenTests` (real 12 KB sample `igsu-nz-sample.gdb.zip`, one UAT box, 8/11/100 spec: tiles,
  outlines, UAT measures, statistics, catalog) and `ClimateGoldenTests` (real `anm-tmax-2025-sample.nc`, the pipeline's
  locator over two test UATs: cell table + reduced year as cached JSON). Each pins `version → hash`; a new version adds a line.
- **`--keep <ids>`:** `PipelineOptions.KeepIds` (refused with `--force`, with an id also in `--only`, without ids; an
  unknown id exits 2); `StepFingerprint.KeepByRequest` keeps the previous entry and files with the warning
  `build.kept-by-request` (`PipelineOptions.KeptByRequestCode`) and keeps its recorded fingerprint, so a later plain build
  sees the change; a step never built, failed or with a missing or unreadable file runs. All steps through
  `StepExecutor.KeepAsync` and boundary levels (`BoundaryInputs.UnchangedAsync`). `tools/data/pack.sh` refuses such a report.
- **`--dry-run`** now prints a code check (steps whose recorded code hash is no current module's) and, for steps with a
  "valid until" date, whether their cached analysis exists for this code, zip and geography (the flood analysis).
- **Geography hash:** it hashes the entity list (SIRUTA), not the boundaries, so boundaries rebuilt by a code change
  leave it unchanged; checked: after a `Core/Geography` edit the cached flood analysis was found and reused.

Measured in agent P's clone (other agents running; dry runs and probes need no lock):

| Edit | Before: steps rerun / flood / climate | After: steps rerun / flood / climate |
|---|---|---|
| (a) doc-comment line in `Core/Geography/GeoMatcher.cs` | 237 + 3 boundaries / recompute / cached | none (hashes byte-identical) / cached / cached |
| (b) new unused `PackageVersion` line | 237 + 3 / recompute / recompute | 237 + 3 / cached / cached |
| (c) code line in `Core/Geography/LevelSums.cs` | 237 + 3 / recompute / cached | 237 + 3 / cached / cached |

- The new keys missed the old caches once: `build --only ro-flood-zones,ro-flood-zone-share` 2,031 s wall (analysis
  1,892 s, under load; 751 s alone in wave 21); `build --only ro-climate-uat` 553 s (195 files reduced in 529 s). Both
  outputs byte-identical to the base data (12,896 flood rows, `tiles.pmtiles`, GeoJSON, climate files).
- With edit (c) applied, the same flood `--only` run: 44 s wall, analysis read from the cache (step 0.4 s, the polygons
  check included), outputs again identical.
- Not done: steps still rerun for any shared-code change (b, c); option 3 (reachability) stays open for the wave's end measure.
