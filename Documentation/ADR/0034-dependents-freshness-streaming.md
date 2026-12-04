# ADR-0034: Dependents, unchanged boundaries, `build --changed` and the streaming raw store

**Status:** Accepted (2026-12-04, wave 8, roadmap B6 + B7)

## Context
- `--only x` rebuilt x and, silently, every derived dataset whose inputs named x directly: not a ratio of a ratio, in
  registration order (an input registered later was read in its previous version), not listed anywhere, no way to stop it.
- Geography, both boundary levels and the 6.9 MB UAT tile archive were rebuilt on every run: measured 1.4 s + 16.5 s
  in the 2026-12-04 base build, more than the three datasets of a typical `--only` run (24 s in all, 6 s without them).
- A scheduled refresh (roadmap D8, owner's CI) needs to know which sources changed without downloading them all.
  The sources say it themselves: CKAN `package_show` has `metadata_modified` (it moves when a resource is uploaded),
  Eurostat JSON-stat has `updated`, INS TEMPO's matrix metadata has `ultimaActualizare` (`dd-MM-yyyy`, e.g.
  `27-08-2026` for GOS106B, checked 2026-12-04), files on a plain web server have `Last-Modified` (Geofabrik). ArcGIS
  queries (ANCPI), USGS queries, ANM and census pages carry no usable date.
- B7 asked for downloads on disk, not in memory. `RawStore` already streamed every download to a `.part` file hashed as
  written (ADR-0017); the three largest readers (IGSU zip, Geofabrik PBF, ANPM E1a) already read from the file. Missing:
  a timeout once the headers arrived (HttpClient's timeout stops there), a stream method on `RawFile`, and the same
  file downloaded twice in one `--refresh` run (both flood artifacts read the 966 MB zip).

## Options
1. Dependencies declared again per dataset (a `dependsOn` list). Duplicates what the ratio definitions already say.
2. **Dependencies from `IDerivedDatasetBuilder.InputDatasetIds`**, which the ratio builder fills from its definition (C#
   today, JSON spec files after ADR-0031): nothing new to declare.
3. For `--changed`, a probe declared on each builder: every builder edited, and a declaration that can drift from what
   the builder really reads.
4. **Record what each step really read**: the raw store adds each request to an ambient log (`RawRequestLog`, an
   `AsyncLocal` scope the runner opens per step); after the step the requests become the sources' own dates. No builder
   changes. Steps that share an in-process cache (local budgets) may record nothing for later steps: those are "unknown".
5. "Unknown" sources: skip (risks never picking up a change) or rebuild (costs time).

## Decision
Options 2 and 4; for unknown, rebuild by default and skip with `--changed=strict`.

- **Dependents.** `--only` adds every derived dataset that reads a selected id, transitively; derived datasets are built
  inputs first (`StepSelection.InBuildOrder`; a cycle stops the build, exit 2). The log and the report's `run` list
  them; `--no-dependents` leaves them (listed as `notRebuilt`, a warning). `--with-dependents` is the default.
- **Boundaries.** A boundary step records `inputs`: a SHA-256 of the code (the BusinessLogic assembly's MVID, which
  changes with any code change, plus the NetTopologySuite version), the geography (edition, source, every entity) and
  each source file it read (URL and SHA-256, as in the raw cache), and `builtAt`. The next build checks those files in
  the cache without network (`IRawStore.TryGetCachedAsync`); same hash and the catalog's files present → the files are
  kept, the step is copied with `build.unchanged` (info). Rebuilt when anything differs, a file is not cached,
  `--refresh` is given, or the step id is named (`--only boundaries-lau`). The geography step itself still runs.
- **`build --changed`.** Each dataset and overlay step records `sources` (deduplicated): `ckan` (package_show →
  `metadata_modified`; its resource files are covered), `ckan-search` (count + latest `metadata_modified`), `eurostat`
  (`updated`), `tempo` (`ultimaActualizare`; that matrix's pivot queries are covered), `http` (`Last-Modified`, kept in
  the raw cache metadata from now on); other requests are counted as `unprobed`. `--changed` repeats each metadata
  request uncached (HEAD for `http`), once per source per run, and decides per step: never built, failed or stale →
  run; no `sources` recorded → unknown; any source changed → yes (run); any source without a date, a failed probe or
  an unprobed request → unknown (run, or skip with `strict`); else no (skip). The steps that run use fresh downloads (a
  refreshing request scope, each file once per run); derived datasets follow as dependents. Each checked step gets
  `freshness` (checked at, changed, ran, reason, per source built/live/changed). When nothing changed, only the report
  is written: the catalog and every artifact keep their bytes. Freshness is not in `catalog.json`. `--dry-run` prints the
  check and the selection and writes nothing. Geography and boundary sources are not probed (`--refresh` for them).
- **Raw store (B7).** Downloads keep streaming to a uniquely named `.part` file hashed while written; a body that sends
  nothing for the HTTP timeout (5 min) fails as `SourceUnavailableException`; `RawFile.OpenRead()` gives a sequential
  stream (E1a, CKAN and TEMPO metadata read through it); a refresh fetches a request once per process. Empty bodies are
  still never cached; `--refresh` still ignores the cache.

## Consequences
+ `--only` says what it rebuilds and can be told not to. Ratios of ratios read this build's inputs.
+ A repeated run skips both boundary levels: the same three-dataset `--only` run went from 24 s to 6 s, byte-identical.
+ A weekly `build --changed` asks ~45 small metadata requests (about 3 s live on 2026-12-04) and rebuilds what changed.
− The first `--changed` after this change finds no recorded sources: every step is unknown until it has been built once.
− Any code change rebuilds the boundaries once (the MVID is the safe proxy for "boundary code changed").
− CKAN dates the package, not a file replaced at the same external URL; a metadata edit counts as a change (a rebuild
  that publishes the same version).
− `build-report.json` gains optional `run`, `sources`, `inputs`, `freshness` members (the report schema of ADR-0033
  is regenerated); no catalog or contract change.

## Amendment (2026-12-04, wave 10 F, roadmap D8): the changelog
`freshness` says when a step's sources were last checked, and a version's `yyyyMMdd` prefix when its content last
changed; neither says what changed over time, and the build report keeps only the last run. A "what's new" view
needs a record that grows.

- **`changelog.json`** in the publish folder (`Publishing/PublishedChangelog`, record `Domain/Build/Changelog.cs`,
  schema `changelog.schema.json`): `{schemaVersion: 1, entries: [...]}`, newest first, every entry kept. An entry is
  `{date, kind: dataset|overlay, id, change: added|changed|removed, version, previousVersion?, observationCount?,
  previousObservationCount?}` (overlays: `featureCount?`, `previousFeatureCount?`).
- **When.** `ArtifactPublisher.PublishCatalog` compares the new catalog with the one still on disk before replacing
  it: an id new to the catalog is `added`, a different version is `changed`, an id gone is `removed`; the date is the
  build's (UTC). One build's entries go first, by kind and then id. A failed or stale step keeps its previous entry
  and version, and an unchanged rebuild keeps its version, so neither adds anything; with no entry the file keeps its
  bytes. A `--changed` run that builds nothing writes no catalog and so no entry. A file that does not parse stops the
  catalog write and names the file (fix it, or delete it to seed it again). The runner keeps every previous
  catalog entry it did not build (also of a builder no longer registered); since wave 12 it passes the entries of
  builders that no longer exist to `PublishCatalog`, which records each as `removed` once (the entry stays).
- **Seed.** When the file is missing, it is written with one `added` entry per published dataset and overlay, dated
  from its version's `yyyyMMdd` prefix and marked `seeded: true`. That date is when the current content was first
  published, **not** when the dataset was added: there is no history to read, and the seed does not invent one. The
  web app words a seeded entry "Current version", not "Added". First seed, 2026-12-04: 135 entries (124 datasets, 11
  overlays), all dated 2026-12-04 (the credits amendment of ADR-0025 gave every artifact a new version that day).
- **Web.** `LocatrixDataSource.changelog()`; `FreshnessStore` (fetched only when a view asks). Dataset list and page:
  "Last changed" (version date) and "Last checked" (the step's `freshness.checkedAt`, shown only when a `--changed`
  run checked it). Dashboard: a "Recently changed" card, each dataset or layer once, in words; without a changelog it
  lists the versions' dates and says so.

Consequences: + a growing, schema-checked record of what changed, without reading git; − the file grows by one entry
per changed artifact and build (a full rebuild after a contract change adds ~135 entries, ~30 KB); − "Last checked"
on the dataset list costs the build report download (2.9 MB, cached) the first time the list opens.
