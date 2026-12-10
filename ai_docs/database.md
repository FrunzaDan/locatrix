# Database (published artifacts)

## What it is

There is no database in Milestone 1 (ADR-0001): the published files in `src/UI/public/data/` are the app's
data store, written by `ArtifactPublisher` through `IArtifactStore` (`ArtifactFileStore`); outside git as a versioned
bundle (ADR-0039: `data-bundle.json` pins version and SHA-256; `tools/data/pack.sh`, `fetch.sh`).
PostgreSQL + PostGIS arrive in M2 behind `Locatrix.DataAccess`.

## Key files / paths

- `catalog.json` (core, compact, `schemaVersion` 3, ADR-0044): countries (`levels[].hasBoundaries`, `boundaries`,
  `boundarySources`), sources, `datasets[]`, `overlays[]`, `scenes?` (ADR-0043); optional (ADR-0029): `levels[].plural`/`counts`, `featured`, `categories`. Split off:
  `catalog-details.json` (`{id, sourceUrls, notes}`, datasets also `indicators[{id, description}]`) and
  `catalog-texts/<lang>.json` + `<lang>.details.json` (`{schemaVersion, generatedAt, language, part, texts}`); one build
  shares `generatedAt`; core written last (`Core/Publishing/CatalogFiles`), read back as one by `CatalogFiles.Read`.
  `catalog-descriptions/<datasetId>.json` (every English description, `language: null`) and `<datasetId>.<lang>.json`
  (differing translations, empty when none), `{schemaVersion, generatedAt, datasetId, language, descriptions}`
  (ADR-0044, wave 15); written by `CatalogFiles.Serialize`, not read back (the details keep the descriptions).
- `checks.json` (ADR-0042): two-source findings, read by the dashboard and Data operations ([two-source-checks](two-source-checks.md)).
- `geo/<CC>/entities.json` (optional `formerIds`, ADR-0023), `boundaries-nuts2.geojson` (regions dissolved from the
  counties, ADR-0035), `boundaries-nuts3.geojson`, `boundaries-lau.geojson`; UATs also as
  `boundaries-lau.pmtiles` (6.9 MB, layer `lau`, id + name) and `bounds-lau.json` (bbox per UAT), listed in the
  catalog's `boundaryTiles` (ADR-0016 amendment).
- `datasets/<id>/observations.json`: `columns` + `rows: [indicator, geo, period, value]`, plus a `flag` column
  (source status code or null) when any value has one; the catalog dataset's `flags` give `{code, label, count}`
  in the source's words (ADR-0009 amendment), `seriesBreak` / `coverageGap` (ADR-0027) when set. Readers accept 4 or 5 columns.
- Over 1 MiB (5 MiB until 2026-12-10), `observations.json` is a manifest (`parts: [{year, path, observationCount, hash}]`, no `rows`, plus
  `coverage`: indicator → level → periods with a value; `earlier`: indicator → year → places whose last row is
  before the indicator's last year); rows in `datasets/<id>/years/<yyyy>.json`, no version (ADR-0009, 2026-12-03).
- `overlays/<id>/features.geojson`: RFC 7946, only declared properties. `overlays/<id>/tiles.pmtiles`: vector tiles
  (ADR-0016), HTTP Range (206); warns over 10 MB. Large point overlay: latest year in GeoJSON, all in PMTiles (ADR-0045).
- `licence` (optional, ADR-0018) on a dataset or overlay: its own licence (ODbL for OSM-derived data: the `ro-osm-*`
  datasets and ratios, `ro-osm-*-points` layers, `ro-osm-health-distance`, ADR-0036). Absent: each source's licence applies.
- Credits (ADR-0025, 2026-12-04 amendments): every observations file, manifest, yearly part, overlay GeoJSON, boundary
  GeoJSON (contents type `boundaries`, id = level) and `entities.json` (type `geography`, id = country) has
  `attribution`, `licence?`, `sources`, `contents`, `disclaimer` before the data (`Core/Publishing/PublishedCredits`; part of
  the version hash); `*.pmtiles` carry `attribution` in their metadata.
- `build-report.json`: a step per geography, boundary level, dataset and overlay with its issues; `run` (mode,
  requested, dependents), per step `sources`, `freshness`, `inputs` (fingerprint), `keptSince` (ADR-0034).
- `build-inputs.json` (ADR-0038, `Core/Publishing/PublishedBuildInputs`): each step's source files for its fingerprint, never
  read by the app; a step without its entry (or another hash) runs once. It travels with the report in the bundle.
- `changelog.json` (ADR-0034 amendment): `{date, kind, id, change: added|changed|removed, version, previousVersion?,
  counts}`, newest first, appended when the catalog is written (stale or unchanged adds nothing; missing → seeded).
- `data/raw/<source>/<sha>.bin|.json`: download cache (`RawStore`, keeps `Last-Modified`; form posts keyed by
  `RawForm.Key`), git-ignored; `data/raw/_computed/<id>/<key>.bin`: reduced tables (ADR-0038, ADR-0049); `--refresh`
  ignores the cache and clears the reduced tables.
- Places: [place-files](place-files.md). Models, schemas and generated TS: [artifact-contract](artifact-contract.md).

## How it works

- Status: `published` (clean), `partial` (warnings), `stale` (this build failed; previous version kept), `failed`.
- Version = `yyyyMMdd-<sha8 of content>` (`ArtifactVersion`; datasets: credits + rows; overlays: GeoJSON + tiles); unchanged keeps it.
- Nothing is deleted because a build failed. `--only <ids>` keeps every other catalog entry and report step. A renamed
  entry (`formerIds`, from the pack's `FormerIds`, ADR-0063) drops its old entry and folder once it publishes (`FormerFolders`).
- Derived datasets read their inputs back from the published observations (this build's or the previous one).

## Gotchas / conventions

- Contract changes bump `schemaVersion` (optional fields do not). `--out <dir>` builds without touching the data.
