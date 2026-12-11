# ADR-0049: Large source files: streamed, reduced once, cached by fingerprint

**Status:** Accepted as implemented (wave 15). Amends ADR-0038 (step fingerprints). Research 07 ADR 9 (C6). Raster
reading came later (ADR-0068).

## Context
- APIA's LPIS layers are 1.0–1.6 GB shapefile zips per year (CC BY 4.0, SIRUTA in every DBF row); SEAP direct
  purchases are 50–175 MB per quarter; RO-ADAPT CSVs ~25 MB each. The machine has 8 GB; the CLI runs with a 3 GiB
  heap cap. A broken 1.6 GB download restarted from zero, and nothing cached what a builder reduced a file to.
- Rejected: `ReadAllBytes` (does not fit beside the rest); preprocessing outside the repo (breaks "the pipeline is the
  only path from source to artifact").

## Decision
- **Large files** (over 64 MB) are read only through `RawFile.OpenRead()`. A partial download resumes with `Range` +
  `If-Range` when the server answers 206, otherwise restarts (data.gov.ro answers 200, so it restarts); size and
  SHA-256 recorded as before; POST never resumed.
- **Reduced caches** (`ReducedCache` over `IComputeCache`, under `data/raw/_computed/`, git-ignored): key = format,
  reducer code hash and raw SHA-256s; `--refresh` removes them; an unreadable entry is reduced again.
- **No geometry unless needed:** when rows carry the place code (APIA's SIRUTA), only the zip's `.dbf` is read
  (`DbfTable`: forward, named columns only, `.cpg` encoding); otherwise geometry is streamed feature by feature.
- Raw files over 500 MB are listed in the build report per builder (`source.large_file`).

## Consequences
- APIA: 2 × ~2.4 GB and 3.1 GB `.dbf` reduced in 3–5 s, 0.1 s from cache; peak resident 1.16–1.81 GB for the
  process tree. `data/raw` grows by several GB.
