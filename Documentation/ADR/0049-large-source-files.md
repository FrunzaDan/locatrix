# ADR-0049: Large source files: streamed, reduced once, cached by fingerprint

**Status:** Accepted as implemented (wave 15, agent L; proposed 2026-12-04 in wave 15 (`Documentation/Roadmap/history.md`)). Amends ADR-0038 (step fingerprints).
Research 07 ADR 9 (C6); raster reading (NetCDF, COG) is left to a later amendment.

## Context
- APIA's LPIS layers are 1.0–1.6 GB shapefile zips per year (CC BY 4.0, SIRUTA in every DBF row); SEAP's direct
  purchases are 50–175 MB per quarter; RO-ADAPT's CSVs are ~25 MB per parameter and scenario; the ANM grid, GHSL and
  CORINE are rasters. The machine has 8 GB; the CLI runs with a 3 GiB heap cap.
- `IRawStore` already streams downloads to disk and hashes them as written; `RawFile.OpenRead()` reads a file in one
  forward pass (B7). A broken download of a 1.6 GB file starts again from zero, and nothing caches what a builder
  reduced a big file to, except the flood analysis under `data/raw/_computed` (ADR-0038).

## Options
1. **Stream, resume, read once, keep a reduced cache.** Downloads stay streamed to their cache file and resume where
   the server allows ranges; the builder reads the file as a stream (for a shapefile zip: the
   `.dbf` member only when no geometry is needed); the reduced table (per place, per category) is cached under
   `data/raw/_computed/<dataset>/` keyed by the file's SHA-256 and the builder's code hash.
2. `ReadAllBytes` as most builders do. A 1.6 GB array does not fit beside the rest under the heap cap.
3. Preprocess outside the repo. Breaks "the pipeline is the only path from source to artifact".

## Decision
Option 1:
- **Large files** (over 64 MB) are read only through `RawFile.OpenRead()`, never `ReadAllBytes()`; a partial download
  is resumed with a `Range` request when the server answers 206, otherwise restarted; the final size and SHA-256 are
  recorded with the cache entry as today.
- **Reduced caches** live in `data/raw/_computed/<dataset-id>/<sha256-prefix>.json` (git-ignored) and are part of the
  step fingerprint; `--refresh` removes them.
- **No geometry unless needed:** when the source carries the place code per row (APIA's SIRUTA), only attributes are
  read; when it does not, geometry is read feature by feature (`ShapefileReader`) and never collected.
- Raw files over 500 MB are listed in the build report (name, size, date) so a fresh machine knows what it downloads.

## Consequences
- APIA farmland per UAT costs one download per year and a few minutes once; later builds read the reduced cache.
- `data/raw` grows by several GB (git-ignored); the agent-wave `rsync` of `data/raw` copies it once.
- Raster sources still need a reader (later amendment); this ADR fixes only how big files are fetched and reduced.

## Implementation (wave 15, agent L)
- `RawStore` resume (`.bin.part` + `.part-meta`, `Range` + `If-Range`, 206 appends, 200 restarts, 416 or a wrong
  offset starts over, `DownloadAttempts` 3, POST never resumed). data.gov.ro answers a Range with 200: it restarts there.
- `Pipeline/ReducedCache` over `IComputeCache`: key = SHA-256 of format, reducer code hash and raw SHAs; `cache.reused`
  reported; an unreadable entry is reduced again. Its inputs are already in the step fingerprint, so no runner change.
- `Sources/Shapefile/DbfTable`: a zip's `.dbf` alone, forward, only the named columns, `.cpg` encoding, deleted rows
  counted. The 500 MB listing is per builder (`source.large_file`), not pipeline-wide.
- APIA: 2 × ~2.4 GB and 3.1 GB `.dbf` reduced in 3–5 s, 0.1 s from the cache; peak resident 1.16–1.81 GB for the
  whole process tree (places step included).
