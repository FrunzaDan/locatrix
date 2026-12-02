# Database (published artifacts)

## What it is

There is no database in Milestone 1 (ADR-0001): the published files in `src/UI/public/data/` are the app's
data store, written by `ArtifactPublisher` through `IArtifactStore` (`ArtifactFileStore`) and committed to git.
PostgreSQL + PostGIS arrive in M2 behind `Locatrix.DataAccess`.

## Key files / paths

- `catalog.json`: countries (`levels[].hasBoundaries`, `boundaries`, `boundarySources` level → source id),
  sources (licence, attribution), `datasets[]`, `overlays[]` (contract: `ARCHITECTURE_AND_DESIGN.md` §6, ADR-0009).
- `geo/<CC>/entities.json`, `geo/<CC>/boundaries-nuts3.geojson`, `boundaries-lau.geojson`.
- `datasets/<id>/observations.json`: `columns` + `rows: [indicator, geo, period, value]`.
- `overlays/<id>/features.geojson`: RFC 7946, only declared properties. `overlays/<id>/tiles.pmtiles`: vector tiles
  (ADR-0016), binary, read with HTTP Range (the host must answer 206); size in the build report, warning over 10 MB.
- `build-report.json`: one step per geography/boundary level/dataset/overlay with its issues.
- `data/raw/<source>/<sha>.bin|.json`: download cache (`RawStore`), git-ignored; `--refresh` ignores it.
- Models: `Locatrix.Domain/*` (C#) and `src/UI/src/app/interfaces/*` (TS), kept in sync by hand.

## How it works

- Status: `published` (clean), `partial` (warnings), `stale` (this build failed; previous version kept), `failed`.
- Version = `yyyyMMdd-<sha8 of content>`; unchanged content keeps the old version.
- Nothing is deleted because a build failed. `--only <id>` keeps every other catalog entry and report step.
- Derived datasets read their inputs back from the published observations (this build's or the previous one).

## Gotchas / conventions

- Changing the contract means bumping `schemaVersion`; an optional field older readers can ignore does not.
- Run the pipeline with `--out <dir>` to try a build without touching the committed data.
