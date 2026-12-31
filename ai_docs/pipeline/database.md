# Database (published artifacts)

Read when: you need the published files, versions, statuses or how publishing works.
Last verified: 2026-12-25, 1c49b69d

## What it is

No database in Milestone 1 (ADR-0001): the files in `src/UI/public/data/` are the app's data store, written by
`ArtifactPublisher` through `IArtifactStore`. Outside git as a versioned bundle (ADR-0039: `data-bundle.json` pins
version and SHA-256; `tools/data/pack.sh`, `fetch.sh`). PostgreSQL + PostGIS arrive in M2 behind `Locatrix.DataAccess`.

## Files

- `catalog.json` (core, compact, ADR-0044): countries (levels, `boundaries`, `boundaryTiles`), sources, `datasets[]`,
  `overlays[]`, `scenes?`, `live[]`. Split off: `catalog-details.json`, `catalog-texts/<lang>.json` (+ `.details`),
  `catalog-descriptions/<datasetId>[.<lang>].json`; core written last (`Core/Publishing/CatalogFiles`).
- `geo/<CC>/entities.json` (`formerIds`, ADR-0023), `codes.json` (each place's codes, not read by the app), `boundaries-<level>.geojson`; UATs also `boundaries-lau.pmtiles`
  + `bounds-lau.json` (ADR-0016) and `centres.json` (ADR-0105; catalog `countries[].centres`: path, level, sources).
- `datasets/<id>/observations.json` (contract 5): `indicators`, `places`, `periods`, `flags?` and `series`, one per
  indicator and period (its `places` as distances when under half have a value); catalog `flags` give
  `{code, label, count}` in the source's words, `seriesBreak` / `coverageGap` / `smallGroup` (ADR-0009, 0027, 0103). A
  computed value with several flags has one joined code ("a+b") with all their marks (`RatioFlags`, ADR-0106). Over 96 KiB it is a
  manifest (`parts`, `coverage`, `earlier`) with the values in `datasets/<id>/years/<yyyy>.json`.
- `overlays/<id>/features.geojson` (declared properties only) and `tiles.pmtiles` (Range requests; warns over 10 MB).
  A large point overlay: latest year in GeoJSON, every year in PMTiles (ADR-0045); its entry has `fileFeatureCount` and,
  when the GeoJSON holds one period, `filePeriod`: the app draws the file for that period, the tiles for others.
- Also: `places/` ([place-files](place-files.md)), `checks.json` ([two-source-checks](two-source-checks.md)),
  `links.json`, `knowledge/<CC>.json` ([knowledge](knowledge.md)), `gaps/<CC>/` (Gaps measures per period, per-year datasets; `?v=<hash>`), `twins/`, `peers/<CC>/<level>.json` ([peers](peers.md)), `content/`, `representation/<CC>.json`, `timetables/<CC>.json`, `timetables/<CC>.tracks.json` (ODbL, ADR-0110),
  `transit/<CC>/<feed>.json` (`patterns` {route, headsign, stops, shape?, along?}, `shapes`? (routes, ADR-0111), `profiles` (seconds between stops), `trips` [pattern, profile, service, start]),
  `relations/<CC>/<level>.json`, its small `<level>.context.json` and `<level>/<dataset>.<indicator>.json` (earlier values, `?v=<hash>`; [relations](relations.md)),
  `timetable-stops/<CC>.json` (catalog `countries[].timetableStops`: per level, places with a rail station or city
  transit stop and how many),
  `search/<CC>/features.json`, `logos/<hash>.<ext>` (publishers' images, ADR-0085), `changelog.json` (ADR-0034; an entry renamed since carries
  `formerId`, an unknown id is warned `changelog.id-unknown`), `build-report.json` (a step with more than 10 issues
  keeps `issueCounts` and `issuesFile`; its list is `build-report/<id>.json`, opened on demand by Data operations),
  `build-freshness.json` (when each step's sources were last checked, for the Datasets list),
  `build-inputs.json` (ADR-0038, fingerprint inputs; never read by the app).
- Overlay entries carry `byteSize` (GeoJSON) and `tiles.byteSize` (uncompressed, measured at publish).
- `licence` (ADR-0018) on a dataset or overlay: its own licence (ODbL for OSM-derived data); absent = each source's.
- Credits (ADR-0025): every data file carries `attribution`, `licence?`, `sources`, `contents`, `disclaimer` before
  the data (`PublishedCredits`, part of the version hash); PMTiles carry `attribution` in their metadata.
- `data/raw/<source>/<sha>.bin`: download cache (git-ignored); `data/raw/_computed/`: reduced tables and compute caches.

## How it works

- Status: `published` (clean), `partial` (warnings), `stale` (this build failed; previous version kept), `failed`.
- Version = `yyyyMMdd-<sha8 of content>` (`ArtifactVersion`); unchanged content keeps it.
- Nothing is deleted because a build failed; `--only <ids>` keeps every other entry. A renamed entry drops its old
  folder once the new one publishes. Derived datasets read their inputs back from published observations.
- Contract changes: [artifact-contract](artifact-contract.md). `--out <dir>` builds elsewhere.
