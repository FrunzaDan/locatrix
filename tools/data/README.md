# Data bundle tools (ADR-0039, accepted 2026-12-05)

The published data (`src/UI/public/data`, 6,308 files, 2.5 GB on 2026-12-10) is a versioned bundle outside git; the committed
pointer `data-bundle.json` pins it. `build.sh` and `run.sh` fetch it when the folder is missing. Needs `jq`, `tar` (bsdtar), `shasum`, `curl` (URLs only).

- `pack.sh [--out <dir>]` packs the data into `locatrix-data-<version>.tar.gz` (default `$TMPDIR`, never inside the
  repo) and writes `data-bundle.json` (version, generatedAt, file, sha256, bytes, files, unpackedBytes, `url: null`).
  `version` is the report's `generatedAt` in UTC (`2026-12-04T12-50-20Z`). The archive is reproducible (same data, same
  SHA-256): sorted entries, uid/gid 0 without names, mode 644, every mtime set to the report's time, `gzip -n`. Files
  only, no directory entries. About 100 s, 417 MB (2026-12-10).
- `fetch.sh <pointer> [--from <file or URL>] [--replace]` checks the SHA-256 (exit 3, file name printed) and the entry
  count, unpacks beside the target and renames it in. A non-empty `public/data` is refused (exit 4) without
  `--replace`; with it the old folder is `data.old-<pid>` until the swap succeeds. `--target <dir>` is for tests.
- `refresh.sh [--basemap] [--out <dir>] [--dry-run]`: the scheduled job: basemap (weekly), `build --changed`, `pack.sh`;
  prints the `gh release create` command and never runs it.

## Releasing a data version (the owner's steps)

1. After the pipeline: `tools/data/pack.sh --out <dir outside the repo>` (the archive and a new pointer).
2. `gh release create data-<version> <dir>/locatrix-data-<version>.tar.gz <dir>/data-bundle.json --title "Data <version>"`.
3. Put the asset's download URL in the pointer's `url`, copy the pointer to the repo root `data-bundle.json`, commit it.
4. CI and fresh clones: `tools/data/fetch.sh data-bundle.json` (build.sh and run.sh do it when the data is missing).

Switching (once, 2026-12-05): `git rm -r --cached src/UI/public/data` (the files stay on disk; `.gitignore` already lists
the folder), then commit with the pointer. History keeps what was committed before.
