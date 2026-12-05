# Database (published artifacts)

## What it is

There is no database in Milestone 1 (ADR-0001): the published files in `src/UI/public/data/` are the app's
data store, written by `ArtifactPublisher` through `IArtifactStore` (`ArtifactFileStore`); outside git as a versioned
bundle (ADR-0039: `data-bundle.json` pins version and SHA-256; `tools/data/pack.sh`, `fetch.sh`).
PostgreSQL + PostGIS arrive in M2 behind `Locatrix.DataAccess`.

## Key files / paths

- `catalog.json` (core, compact, `schemaVersion` 3, ADR-0044): countries (`levels[].hasBoundaries`, `boundaries`,
  `boundarySources`), sources, `datasets[]`, `overlays[]`, `scenes?` (ADR-0043) (contract: `ARCHITECTURE_AND_DESIGN.md`
  §6, ADR-0009); optional (ADR-0029): `levels[].plural`/`counts`, `featured`, `categories`. Split off:
  `catalog-details.json` (per dataset/overlay `{id, sourceUrls, notes}`, datasets also `indicators[{id, description}]`, v3) and `catalog-texts/<lang>.json` (core texts) +
  `<lang>.details.json` (details texts), each `{schemaVersion, generatedAt, language, part, texts}`; one build shares
  `generatedAt`; written core last by `Publishing/CatalogFiles`, read back as one by `CatalogFiles.Read` (v1/v2 too). A large point overlay
  publishes its latest year as GeoJSON and every year in PMTiles (FIRMS, ADR-0045).
  `catalog-descriptions/<datasetId>.json` (every English description, `language: null`) and `<datasetId>.<lang>.json`
  (differing translations, empty when none), `{schemaVersion, generatedAt, datasetId, language, descriptions}`
  (ADR-0044, wave 15); written by `CatalogFiles.Serialize`, not read back (the details keep the descriptions).
- `checks.json` (ADR-0042): two-source findings, read by the dashboard and Data operations ([two-source-checks](two-source-checks.md)).
- `geo/<CC>/entities.json` (an entity's optional `formerIds`: ids it had before, for old links only, ADR-0023),
  `geo/<CC>/boundaries-nuts2.geojson` (8 development regions dissolved from the counties, ADR-0035),
  `boundaries-nuts3.geojson`, `boundaries-lau.geojson`; UATs also as
  `boundaries-lau.pmtiles` (6.9 MB, layer `lau`, id + name) and `bounds-lau.json` (bbox per UAT), listed in the
  catalog's `boundaryTiles` (ADR-0016 amendment).
- `datasets/<id>/observations.json`: `columns` + `rows: [indicator, geo, period, value]`, plus a `flag` column
  (source status code or null) when any value has one; the catalog dataset's `flags` give `{code, label, count}`
  in the source's words (ADR-0009 amendment), `seriesBreak` / `coverageGap` (ADR-0027) when set. Readers accept 4 or 5 columns.
- Over 5 MiB, `observations.json` is a manifest (`parts: [{year, path, observationCount, hash}]`, no `rows`, plus
  `coverage`: indicator → level → periods with a value; `earlier`: indicator → year → places whose last row is
  before the indicator's last year) and the rows are in `datasets/<id>/years/<yyyy>.json`, without
  the version (ADR-0009, 2026-12-03 amendments).
- `overlays/<id>/features.geojson`: RFC 7946, only declared properties. `overlays/<id>/tiles.pmtiles`: vector tiles
  (ADR-0016), binary, read with HTTP Range (the host must answer 206); size in the build report, warning over 10 MB.
- `licence` (optional, ADR-0018) on a dataset or overlay: its own licence (ODbL for OSM-derived data: the `ro-osm-*`
  datasets and ratios, `osm-*` layers, `ro-osm-health-distance`, ADR-0036). Absent: each source's licence applies.
- Credits (ADR-0025, 2026-12-04 amendments): every observations file, manifest, yearly part, overlay GeoJSON, boundary
  GeoJSON (contents type `boundaries`, id = level) and `entities.json` (type `geography`, id = country) has
  `attribution`, `licence?`, `sources`, `contents`, `disclaimer` after its ids and before the data, in English, the
  shape of the app's JSON downloads (`Publishing/PublishedCredits`). Optional for readers; part of a dataset's version
  hash. `*.pmtiles` carry the `attribution` line in their metadata JSON.
- `build-report.json` (never in the catalog, so it does not churn): a step per geography/boundary level/dataset/overlay
  with its issues; ADR-0034: `run` (mode, requested, dependents), per step `sources` (each source's own date as built),
  `freshness` (last `--changed`), `inputs` (fingerprint: hash, code, geography, spec, datasets, other), `keptSince`.
- `build-inputs.json` (ADR-0038, `Publishing/PublishedBuildInputs`): each step's source files for its fingerprint, never
  read by the app; a step without its entry (or another hash) runs once. Commit it with the report.
- `changelog.json` (ADR-0034 amendment, `Publishing/PublishedChangelog`): entries `{date, kind, id, change:
  added|changed|removed, version, previousVersion?, counts}`, newest first, appended when the catalog is written (version
  changed, id added; a builder gone is `removed` once and its entry stays in the catalog; stale/unchanged adds nothing). Missing → seeded from the versions' dates (`seeded: true`).
- `data/raw/<source>/<sha>.bin|.json`: download cache (`RawStore`; the `.json` keeps the server's `Last-Modified`), git-ignored;
  `--refresh` ignores it. `data/raw/_computed/<dataset-id>/<key>.bin`: reduced tables (flood analysis ADR-0038, APIA ADR-0049), one entry per
  dataset; `--refresh` clears them.
- Bundle (ADR-0039, proposed): `tools/data/pack.sh` → `tar.gz` + `data-bundle.json`; `fetch.sh` verifies and swaps it in.
  Places: [place-files](place-files.md). Models, schemas and generated TS: [artifact-contract](artifact-contract.md).

## How it works

- Status: `published` (clean), `partial` (warnings), `stale` (this build failed; previous version kept), `failed`.
- Version = `yyyyMMdd-<sha8 of content>` (datasets: credits + rows; overlays: GeoJSON + tiles); unchanged keeps it.
- Nothing is deleted because a build failed. `--only <ids>` keeps every other catalog entry and report step.
- Derived datasets read their inputs back from the published observations (this build's or the previous one).

## Gotchas / conventions

- Changing the contract means bumping `schemaVersion`; an optional field older readers can ignore does not.
- Run the pipeline with `--out <dir>` to try a build without touching the published data.
