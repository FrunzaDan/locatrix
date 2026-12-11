# ADR-0039: Data bundle outside git

**Status:** Accepted (owner, 2026-12-05: "move the data out of git with the bundle"). Switched 2026-12-05.

## Context
`src/UI/public/data` was 1.1 GB in 4,108 files, and every dataset rebuild rewrote ~3,200 place files in git. The app
and the .NET and e2e tests read the real files. Test fixtures instead of real data were rejected (many e2e rewrites).

## Decision
- `src/UI/public/data` is packed as one reproducible `locatrix-data-<version>.tar.gz` (version = the build report's
  `generatedAt`), published as a GitHub release asset (object storage is the alternative; only the `url` changes).
- The pointer `data-bundle.json` (`version`, `file`, `sha256`, `bytes`, `files`, `unpackedBytes`, `url`) is committed at
  the repo root and pins the data the tests run on.
- Tools in `tools/data/`: `pack.sh`, `fetch.sh` (verifies SHA-256 and count, atomic rename), `refresh.sh` (prints the
  upload command, never runs it). `build.sh` and `run.sh` fetch the bundle when `public/data/catalog.json` is missing.
- `.gitignore` lists `/src/UI/public/data/`.

## Consequences
+ The repository stops growing with every rebuild; a checkout gets exact, checksummed data.
− A fresh clone needs network access before it can build or test; the pointer must be updated per data release.

## Switch, 2026-12-05
First bundle `locatrix-data-2026-12-05T06-44-53Z.tar.gz` (307,029,260 B, 4,892 files), released on `FrunzaDan/locatrix`
as tag `data-2026-12-05T06-44-53Z`; fetch gave a tree identical to the original. Data removed from git in `f2da0e2`.
