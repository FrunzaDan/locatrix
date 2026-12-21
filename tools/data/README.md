# Data bundle tools (ADR-0039)

The published data (`src/UI/public/data`) is a versioned bundle outside git; the committed
pointer `data-bundle.json` pins it. `build.sh` and `run.sh` fetch it when the folder is missing. Needs `jq`, `zstd`, `tar` (bsdtar), `shasum`, `curl` (URLs only).

- `pack.sh [--out <dir>]` packs the data into `locatrix-data-<version>.tar.zst` (`zstd -10 --long=27`; default `$TMPDIR`, never inside the
  repo) and writes `data-bundle.json` (version, generatedAt, file, sha256, bytes, files, unpackedBytes, `url: null`).
  `version` is the report's `generatedAt` in UTC (`2026-12-04T12-50-20Z`). The archive is reproducible (same data and zstd release, same
  SHA-256): sorted entries, uid/gid 0 without names, mode 644, every mtime set to the report's time. Files
  only, no directory entries.
- `fetch.sh <pointer> [--from <file or URL>] [--replace]` checks the SHA-256 (exit 3, file name printed), unpacks
  beside the target, checks the file count and renames it in. `.tar.gz` bundles (before 2026-12-21) still work. An
  interrupted download stays in `$TMPDIR/locatrix-bundle-<sha>.part` and is continued (five tries, then the next run). A non-empty `public/data` is refused (exit 4) without
  `--replace`; with it the old folder is `data.old-<pid>` until the swap succeeds. `--target <dir>` is for tests.
- `check-version.sh <pointer> <data dir>`: one line when the local data is older or newer than the pin (`build.sh` and
  `run.sh` print it); it never replaces anything and always exits 0.
- `refresh.sh [--basemap] [--out <dir>] [--dry-run]`: the scheduled job: basemap (weekly), `build --changed`, `pack.sh`;
  prints the `gh release create` command and never runs it.

## Releasing a data version (the owner's steps)

1. After the pipeline: `tools/data/pack.sh --out <dir outside the repo>` (the archive and a new pointer).
2. `gh release create data-<version> <dir>/locatrix-data-<version>.tar.zst <dir>/data-bundle.json --title "Data <version>"`.
3. Put the asset's download URL in the pointer's `url`, copy the pointer to the repo root `data-bundle.json`, commit it.
4. CI and fresh clones: `tools/data/fetch.sh data-bundle.json` (build.sh and run.sh do it when the data is missing).
