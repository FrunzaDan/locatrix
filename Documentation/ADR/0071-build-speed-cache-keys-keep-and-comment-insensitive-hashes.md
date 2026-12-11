# ADR-0071: Build speed: compute caches keyed by what they compute, `--keep`, comment-insensitive code hashes

**Status:** Proposed (wave 22, 2026-12-07; owner: "find a solution not to build the whole thing … it just takes too
long"). Amends ADR-0038 (keeping unchanged steps) and ADR-0068 (the climate cache).

## Context
- Wave 21's full build took 1,344 s, the flood analysis alone 751 s. Its cache key hashed whole `Core/` folders and
  all package versions, so unrelated edits recomputed it. Every step reran on any shared-code change, comments
  included, and nothing could keep a step whose fingerprint changed.
- Per-step reachability hashing of compiled code (IL analysis) was kept as a later option (new package, large change).

## Decision
- **Compute caches** (flood analysis, climate reduction): key = `AnalysisVersion` (a constant bumped by hand) + the
  analysis's own files + the versions of the packages it uses + runtime major.minor + its inputs' SHA-256 + geography
  (`StepCode.AnalysisHash`; a path covering no file or an unknown package throws). UAT polygons are keyed by their own
  hash, not by the code that reads them. Golden tests (`FloodGoldenTests`, `ClimateGoldenTests`) run each analysis on
  a small real fixture and pin `version → hash`, so a result change without a version bump fails.
- **`build --keep <ids>`:** the named steps keep their output whatever changed, with the warning
  `build.kept-by-request`; the recorded fingerprint stays, so a later plain build sees the change. Refused with
  `--force`, with an id also in `--only`, or without ids; a step never built, failed or missing a file runs.
  `tools/data/pack.sh` refuses a report with that warning: a release is a real build.
- **Code hashes:** C# files are hashed without blank lines and lines whose trimmed text starts with `//` (the
  `LocatrixCodeHash` MSBuild task and `Core/Pipeline/StepCodeText`, compared by a test). Trailing comments still count;
  a `//` line inside a multi-line string is a known blind spot. Other files are hashed as they are.
- `--dry-run` prints steps whose recorded code hash matches no module and whether cached analyses exist.

## Consequences
- Measured (wave 22): a doc-comment edit in `Core/Geography` reruns nothing (was 237 steps + flood recompute); a new
  package line or a code line in `Core/Geography` still reruns 237 steps but reuses the flood and climate caches. With
  a cached analysis the flood `--only` run takes 44 s. Outputs byte-identical.
- Steps still rerun for any shared-code change; reachability hashing stays open.
