# ADR-0009: Versioned published artifact contract

**Status:** Accepted (2026-12-02). Machine-checked since ADR-0033; current version is contract v4 (ADR-0063).

## Context
The pipeline and the SPA are decoupled through files. Later an API replaces those files.

## Decision
A documented JSON contract (`schemaVersion`, see `ARCHITECTURE_AND_DESIGN.md` §6): `catalog.json`,
`geo/<CC>/entities.json`, `geo/<CC>/boundaries-<level>.geojson`, `datasets/<id>/observations.json`,
`build-report.json`. Dataset `version` = `<yyyyMMdd>-<first 8 hex of SHA-256 of the normalised content>`, so an
unchanged source keeps its version. Optional new members never bump `schemaVersion` (ADR-0070).

## Consequences
+ The frontend runs without the pipeline; the contract maps onto future API DTOs.
− Only the latest version is served; history lives in the data bundles (ADR-0039) and the raw cache.

## Amendments
- **2026-12-02, source status flags.** `observations.json` may have a fifth column `flag` (the source's code as
  published, or `null`), written only when some value has one. The catalog lists `flags: [{code, label?, count}]`
  with the source's label (Eurostat `extension.status.label`; codes b, d, e, f, i, m, n, p, u per
  https://ec.europa.eu/eurostat/web/main/data/database). An undescribed code keeps the bare code and raises
  `source.flag_unknown`. Flags use neutral colours; CSVs get `flag` and `flag_meaning`.
- **2026-12-03, large datasets per year.** An observations file above `SplitBytes` is published as
  `datasets/<id>/years/<yyyy>.json` parts (no version, so an unchanged year keeps its bytes); `observations.json`
  becomes a manifest (`parts: [{year, path, observationCount, hash}]`, `coverage`, `earlier`). The app adds the part
  hash as `?v=`, loads only the years a view needs, and refuses a part that does not match the manifest. Splitting
  changes no version.
- **2026-12-03, series breaks.** A catalog flag may have `seriesBreak: true` when the source's code list defines it as
  a break (Eurostat `b`; `ro-gdp-nuts3` carries it on 42 values, 2012). Charts draw a dashed "Break in series" line.
- **2026-12-03, coverage gaps (ADR-0027).** A catalog flag may have `coverageGap: true`; a code may be Locatrix's own
  (`unmapped`). Ratios carry only flags they name (`CarriedFlags`); others are reported `derived.flags-not-carried`.
- **2026-12-04, note: credits (ADR-0025).** Observations files and overlay GeoJSON may carry `attribution`,
  `licence?`, `sources`, `contents`, `disclaimer` before the data. The version hash covers credits and rows.
- **2026-12-04, place files (ADR-0037).** New artifact kind `places/<CC>/<level>/<id>.json`, pointed to by
  `countries[].places`.
- **2026-12-10, split at 1 MiB.** `SplitBytes` lowered from 5 MiB to 1 MiB (56 more datasets split), so a map loads
  only the year it shows (~20 kB gzipped for `ro-population-uat`).
