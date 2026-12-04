# ADR-0037: Place files: one published file per place with every indicator's series and its latest rank

**Status:** Accepted (2026-12-04, wave 10 agent P, roadmap D2; owner: full series; the measured 449 MB is committed,
owner decision of 2026-12-04, see Consequences). Amends ADR-0009 (a new artifact kind); builds on ADR-0015 (rank 1 = better side),
ADR-0027 (coverage gaps), ADR-0033 (schema) and ADR-0034 (dependents).

## Context
- A place page, the God's Eye dossier and a "compare a few places" chart need everything about one place. Today the
  browser downloads every dataset that has a value for it: 124 datasets, ~13.5 M values, many split per year (ADR-0009
  amendment), so a UAT's profile means dozens of files and tens of MB to read a few hundred values.
- "Rank among places of a similar size" needs population bands that are the same for everyone; computing them in each
  browser from whatever happens to be loaded is not reproducible (owner decision O6 was pending on that).
- The CLI's heap is capped at 3 GiB; the published observations are ~600 MB of JSON.

## Options
1. Keep loading datasets in the browser (no change). Rejected: cost grows with every dataset.
2. **One file per place, written by the pipeline from the published observations**, with the latest value's rank.
3. One file per place and dataset. Rejected: ~400,000 files for the same bytes.
4. Latest values only (no series). Rejected by the owner (2026-12-04): full series.

## Decision
Option 2: `places/<CC>/<level>/<id>.json` for every place at every level (the country too), contract
`Locatrix.Domain/Places/PlaceModels.cs` → `schema/place.schema.json`; the catalog's `CountryInfo.places`
(`{path, levels}`) says where they are, absent until the step first succeeds.
- **Step `places`** (`BusinessLogic/Places/PlaceFilesBuilder`), one per country after the overlays, reading the
  published observations of every catalog dataset (this build's version or the kept one) **one dataset at a time** into
  compact columns (`PublishedValues`), so memory holds one dataset plus the output. It is a dependent of every dataset
  and boundary level (`StepSelection` `DependentStep`, ADR-0034): `build --only <dataset>` rebuilds the place files,
  `build --only places` runs it alone, `--no-dependents` leaves them.
- **Content:** per dataset with a value for the place, `periods` (ascending) and per indicator `values` lined up with
  them (null where none), `flags` only when one is set, and `latest`. Values are copied as published (no rounding,
  no estimate). `missing` lists the datasets published at the level without a value for the place; `parentId` and the
  name come from `entities.json`.
- **Latest** (equal to the web app's `placeProfile`/`rankAt`): the place's last period with a value; peers = every
  place of the level in the country; rank 1 = best with a direction, else the highest; values whose flag is a coverage
  gap are left out of rank, `of`, percentile and average, and a gap value itself has no rank; ties share the better rank
  (the web app's position-based rank differs only on ties); percentile = (of − rank) ÷ (of − 1) × 100, rounded half up
  to one decimal, null below two peers; `countryValue`/`countryFlag` = the country's value in that period; `average` =
  the peers' mean, rounded to the indicator's decimals + 2.
- **Population bands:** quintiles of a level's places by the latest published population, from the country pack's
  `PopulationIndicators` (first with values at the level; Romania: INS population by domicile, Eurostat population,
  census 2021, Eurostat's demographic balance), only for levels with ≥ 50 places (Romania: UATs only); ties never
  straddle a bound. `bandRank`/`bandOf` rank among the band's places with a value in that period.
- **Neighbours:** places of the level sharing a line (not a point) in the level's published polygons (STR-tree of
  envelopes, then the DE-9IM boundary/boundary dimension); empty for levels without boundaries.
- **Credits** as in every file (ADR-0025 amendment), built like the web app's download of several datasets: one
  content entry per dataset with the computed-value notes that apply to the file's level and indicators, each source
  once, the own licence when the datasets have exactly one (ODbL for UATs with OpenStreetMap counts).
- **Versions:** `yyyyMMdd-<sha8>` of the file without its version; an unchanged file keeps it and is not rewritten.
  Files of places that no longer exist are removed. Any error (a dataset file missing, unreadable polygons) fails the
  step and writes nothing: the previous files and the catalog's previous `places` entry stay. The build report step
  `places` lists files written, unchanged and removed, total size and the largest file; above 200 MB a warning.

## Consequences
+ A place's page, dossier and series are one request; bands and ranks are reproducible and the same for every reader.
+ Old catalogs (no `places`) still work: the web app falls back to reading datasets.
− **Committed** (owner, 2026-12-04, after first choosing to keep them out of git the same day): `places/` is part of
  `public/data` in git until O7's data bundle. Every dataset rebuild rewrites the place files that hold it (dataset
  version and ranks change): ~3,200 files (~88 MB compressed) of git history per changed dataset. Every pipeline run
  rebuilds them as a dependent of the datasets; `build.sh` and `run.sh` rebuild them only if the folder is missing.
− Size, measured on the first run (2026-12-04, 124 datasets): 3,232 files, **449 MB** (88 MB gzipped), UAT median
  143 KB, largest the country (406 KB); the step took 40 s and the CLI peaked at 0.8 GB. The series are not the bulk:
  `latest` objects 151 MB, credits' `contents` 79 MB (39 MB of it computed-value notes repeated in every UAT), values
  79 MB, indicator ids/keys 44 MB. Above the owner's first 200 MB limit; the owner accepted it in git.
  The step warns above 1 GiB only. Not taken (they need a contract change): per-level facts and notes in one file per level
  (−95 MB), a column layout per dataset (most of the ~90 MB of repeated keys).
- The web app's own rank (position in a sorted list) can differ from the file's on tied values; the file's is the rule.

## Amendment (2026-12-04, wave 11a N): incremental place files
Every `build --only <dataset>` rebuilt all 3,232 files from all ~13.5 M values (the step: 17–70 s, depending on the
machine's load) to change one dataset's entries.
- **Incremental by default.** The runner passes the datasets it rebuilt (`PlaceFilesInput.Rebuilt`); `--only places`
  (the step named) passes none and is a full rebuild. A dataset's entries are **copied** from the published files when
  it was not rebuilt and its key equals the one it was written with; otherwise (rebuilt, version changed outside the run
  e.g. after `--no-dependents`, new to the files) they are **recomputed** from its observations. A dataset gone from the
  catalog is dropped. Credits, `missing`, `peers.count` and the header are always worked out again from the catalog and
  the geography, so the output is byte-identical to a full run.
- **Key** (`PlaceFilesState.KeyOf`): the dataset's version plus its indicators' ids, directions and decimals and its
  coverage-gap flags, which rank and round the latest values but are not in the version.
- **State** `places/<CC>/.state.json` (a dot file: not an artifact, skipped by the schema check; committed with the
  files): the format (a hand-bumped `FormatVersion` + the place records' member names and types + the band rules), a
  hash of the geography, of each boundary file, of the bands' inputs (each population indicator's dataset key), each
  dataset's key and the warnings of reading it, the neighbour and band issues (repeated when copied, so the build report
  lists the same problems), and a hash of every file's path and version. Written last and only when changed.
- **Full rebuild** when: requested; no or unreadable state; the format, the geography or a band input changed (a
  population dataset's version, the pack's list); every dataset is to be recomputed; the files on disk are not the
  geography's places, one cannot be read, or their versions are not those the state describes (another checkout, a
  failed write). Changed boundaries recompute the neighbours only. The build report's `places.mode` line says which
  mode and why, the datasets recomputed and copied, files read and the step's time.
- **Order.** Datasets are written in catalog order (category, then id) whatever order the run lists them in; before,
  a full `build` wrote builder order and `--only places` catalog order, so the two rewrote every file.
- Files are composed in parallel 256 at a time and written in order; each is serialized once (the version is spliced
  in after the header) and an unchanged one is not put together at all.
- **Measured** (2026-12-04, real data, 124 datasets, machine load 11–24): `--only ro-tourism-intensity` (a ratio, 17,504
  values) 2.2–3.6 s for the step (one run under heavy load 18.6 s), against 17–70 s for `--only places`; files read
  0.9–1.8 s. A real version change rewrote 1,592 files; each incremental result was byte-identical to a following full
  `--only places` (3,233 files with the state, 0 differing), and to the previous code's full output.
- A change to how an entry is computed that keeps the records' shape (a rank rule, a rounding) needs a
  `FormatVersion` bump, or the next incremental run copies old entries.
