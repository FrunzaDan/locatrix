# Refreshing and caching (pipeline)

Read when: you refresh sources, or a build reuses or asks for something you didn't expect.
Last verified: 2026-12-25, 1c49b69d

## What it is

What a build asks the sources again, and what it reuses instead of computing again (ADR-0034, ADR-0038, ADR-0071).
The steps and their fingerprints: [pipeline](pipeline.md).

## Key files / paths

- `Core/Pipeline/`: `SourceFreshness`, `FreshnessPlan`, `StepSelection`, `RunMemo`; `IssueLog.Replay` repeats the issues
  of a result read from a cache.
- `Locatrix.DataAccess/Raw/`: `RawStore`, `CachedCopy`; `data/raw/_computed/`: compute caches.
- `build-freshness.json`: when each step's sources were last checked (written by `--changed`).

## How it works

- `--changed` checks datasets, overlays, `transit` and `timetables` (`ChecksSources`): metadata dates, or a file's
  `Last-Modified` (HEAD, else a GET's headers). "Unknown" (a page, export or query without a date) runs. A `NotChecked`
  step is named with its reason and `build --only <id> --refresh`, never fetched: `representation` (captcha after ~400
  requests), `logos`. Geography and boundaries: neither; a new edition is a deliberate `--refresh`.
- A step that runs for its code alone, or as a dependent, reads the cache (`FreshnessPlan.Refreshes`). Any other asks again
  for each file, once a run: the cached one stays ("unchanged at the source") on a 304, or on a 200 whose headers name the
  same file (its body is cut off unread); rules and the assumption for undated copies: `Raw/CachedCopy`. No date and no
  ETag, and every POST: downloaded. `--refresh` always downloads. Failed GETs are repeated, POSTs never (`RawStore.SendAsync`);
  nor a logo whose host name does not resolve, and a logo request has 10 s in all.
- Compute caches (ADR-0071): `data/raw/_computed/<area>/<key>.bin`, keyed by `StepCode.AnalysisHash` (hand-bumped
  `AnalysisVersion` + own files + package versions) + inputs; golden tests pin results; `--refresh` clears them.
  SEAP contracts are one entry (every authority's place is in the key), exam and school-network files one each; the exam
  entries hold true small-school counts (never publish `_computed`), the under-10 rule is applied after them. The protected areas (share per UAT; outlines
  and tiles) and the OSM extract (`<cc>-osm-extract`, keyed by every filter) are cached too. So are ANAR's flood areas (`AnarFloodCut`,
  23 MB) and the noise layers and areas (`NoiseMapCut`, `NoiseAreaMeasure`): a warm run asks for every file but parses none, and
  repeats the problems found when they were read. A cache that stores issues has `BuildReport.cs` (their codes) in its `CodePaths`.
- `RunMemo<T>` parses the full-resolution UAT polygons once per run (the point locator too, `LowestLevelPlacing`) and
  lets go under memory pressure and after the derived datasets (`RunMemo.LetGoAll`; a later reader loads them again).
  The UAT polygons and protected areas are kept packed (`PackedGeometry`: one `double[]` a ring, 16 bytes a point, not
  40; UAT: 70 MB); results are the same doubles.
- AEP's mayors and each council election are read once a run too (~75 MB). Every step still requests its files itself, so its sources and
  fingerprint are complete; a shared result is never changed.
