# Data bundle tools (ADR-0039, proposed)

The published data (`src/UI/public/data`, 4,108 files, 1.1 GB) stays in git for now. These scripts make moving it out
a matter of the owner's commands. Needs `jq`, `tar` (bsdtar), `shasum`, `curl` (URLs only).

- `pack.sh [--out <dir>]` packs the data into `locatrix-data-<version>.tar.gz` (default `$TMPDIR`, never inside the
  repo) and writes `data-bundle.json` (version, generatedAt, file, sha256, bytes, files, unpackedBytes, `url: null`).
  `version` is the report's `generatedAt` in UTC (`2026-12-04T12-50-20Z`). The archive is reproducible (same data, same
  SHA-256): sorted entries, uid/gid 0 without names, mode 644, every mtime set to the report's time, `gzip -n`. Files
  only, no directory entries. About 50 s, 204 MB.
- `fetch.sh <pointer> [--from <file or URL>] [--replace]` checks the SHA-256 (exit 3, file name printed) and the entry
  count, unpacks beside the target and renames it in. A non-empty `public/data` is refused (exit 4) without
  `--replace`; with it the old folder is `data.old-<pid>` until the swap succeeds. `--target <dir>` is for tests.
- `refresh.sh [--basemap] [--out <dir>] [--dry-run]`: the scheduled job: basemap (weekly), `build --changed`, `pack.sh`;
  prints the `gh release create` command and never runs it.
