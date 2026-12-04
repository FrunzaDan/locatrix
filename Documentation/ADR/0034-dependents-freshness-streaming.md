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
