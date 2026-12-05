# ADR-0039: Data bundle outside git

**Status:** Accepted (owner, 2026-12-05: "move the data out of git with the bundle"). Proposed 2026-12-04 (wave 12
agent G); the code side is switched (see "Switch, 2026-12-05"); the release and the git steps are the owner's.

## Context
- `src/UI/public/data` is 1.1 GB in 4,108 files (the git pack is 182 MB), and every dataset rebuild rewrites ~3,200
  place files. `data/raw` is already git-ignored.
- The app reads it from `APP_CONFIG.dataBaseUrl`; nine .NET test files and the 121 e2e tests run against the real
  files (`dist/` gets a copy from `finish-build.mjs`).
- The host (O8) is not chosen. The weekly refresh (basemap, `build --changed`) needs somewhere to publish to.

## Options
1. Keep committing the data. Works today; history grows with every rebuild.
2. **A release asset** (O7): one `.tar.gz` per build on a GitHub release, plus a small pointer in git. Chosen as the
   first home: no new service, immutable versions, `curl` is enough.
3. Object storage (S3-compatible bucket) behind the same pointer: the alternative if release assets' size or rate
   limits bite. Only the pointer's `url` changes.
4. Fixtures instead of the real data for tests. Rejected (question 2): many e2e tests would need rewriting.

## Decision
- **What moves:** `src/UI/public/data` as one archive `locatrix-data-<version>.tar.gz` (version = the build report's
  `generatedAt`, UTC, file-name safe). `build-inputs.json` and everything the app or tests read stay in it.
- **The pointer** `data-bundle.json` (`version`, `generatedAt`, `file`, `sha256`, `bytes`, `files`, `unpackedBytes`,
  `url`) is committed with the code and pins the data version the tests run on.
- **Tools:** `pack.sh` (reproducible archive and pointer), `fetch.sh` (verify SHA-256 and count, unpack beside the
  target, atomic rename; refuses a non-empty target without `--replace`), `refresh.sh` (the scheduled job; prints the
  upload command, never runs it).
- **Owner's steps to switch:**
  1. `tools/data/refresh.sh` (or `pack.sh`), then `gh release create data-<version> <archive> data-bundle.json`.
  2. Put the asset's download URL in `data-bundle.json` (`url`) and commit the pointer (for example at the repo root).
  3. `git rm -r --cached src/UI/public/data` and add `src/UI/public/data/` to `.gitignore`.
  4. `build.sh` runs `tools/data/fetch.sh data-bundle.json` when `src/UI/public/data/catalog.json` is missing.
- **Tests (question 2):** the e2e and .NET tests keep reading the real data, from the fetched bundle; a version bump of
  the pointer is the only change that moves what they run on.

## Consequences
+ The repository stops growing with every rebuild; a checkout gets exact, checksummed data.
+ Same data gives the same archive bytes, so two packs can be compared by SHA-256.
− A fresh clone needs network access (and the release) before it can build or test.
− The pointer must be updated with every data release, or the tests run on the old version.
− Directory entries and file modes are not kept (files only, mode 644); the data has no executables or empty folders.

## Switch, 2026-12-05 (main session)
- First bundle: `locatrix-data-2026-12-05T06-44-53Z.tar.gz`, 307,029,260 B, 4,892 files, 1,828,660,653 B unpacked,
  SHA-256 `787d6d70…e26e4d43d`; packed in 69 s into `../locatrix-data-bundles/` (outside the repo). `fetch.sh` into a
  temporary folder and into `src/UI/public/data` (the real folder moved aside) gave a tree identical to the original
  (`diff -rq`: 0 lines).
- `data-bundle.json` at the repo root (`url: null` until the owner's release); `build.sh` step 4 and `run.sh` fetch the
  bundle when `public/data/catalog.json` is missing and the pointer has a `url` (a note when `jq` is missing);
  `.gitignore` lists `/src/UI/public/data/`.
- Released 2026-12-05 on the public repo `FrunzaDan/locatrix` (created that day; the owner pushed `main`): tag
  `data-2026-12-05T06-44-53Z`, assets the archive and `data-bundle.json`; the pointer's `url` is the asset's download
  address, which answered HTTP 200 with 307,029,260 B and the same SHA-256. `git rm -r --cached src/UI/public/data`
  run and committed with `.gitignore` and the pointer in `f2da0e2`, pushed (2026-12-05, at the owner's request). Left
  to the owner: `fetch.sh` in CI.
