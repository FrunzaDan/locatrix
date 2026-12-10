# ADR-0009: Versioned published artifact contract

**Status:** Accepted (2026-12-02)

## Context
The pipeline and the SPA are decoupled through files. Later, an API will replace those files.

## Decision
A documented JSON contract (`schemaVersion: 1`, see architecture.md §6): `catalog.json`, `geo/<CC>/entities.json`,
`geo/<CC>/boundaries-<level>.geojson`, `datasets/<id>/observations.json`, `build-report.json`.
Dataset `version` = `<yyyyMMdd>-<first 8 hex of SHA-256 of normalized observations>`, so an unchanged
source keeps the same version hash. Published artifacts are committed to git in Milestone 1.

## Consequences
+ The frontend can be developed and run without the pipeline. The contract maps 1:1 onto future API DTOs.
− Only the latest version is served in M1. History lives in git and in the raw cache.
  Multi-version serving arrives with the database.

## Amendment (2026-12-02): source status flags
Eurostat marks some values as provisional, estimated, a break in the time series and so on. Readers need to see
that, and the app must not hard-code what a code means. JSON-stat carries a `status` per value (a string, an array
or an object keyed by value index, https://json-stat.org/full/#status) and gives the codes no standard meaning;
Eurostat publishes the meaning in `extension.status.label` (checked in the cached responses of 2026-12-02:
`{"p": "provisional", "b": "break in time series"}` for nama_10r_3gdp, `{"e": "estimated"}` for demo_r_pjanaggr3).
Eurostat lists the codes at https://ec.europa.eu/eurostat/web/main/data/database (b, d, e, f, i, m, n, p, u; from
27 January 2025 confidentiality flags are a separate list).

- `observations.json` may have a fifth column, `flag`: the source's code for that value, exactly as published, or
  `null`. The column is written only when at least one value has a flag, so other datasets keep their bytes and
  versions. Readers accept four or five columns; older artifacts load unchanged.
- A catalog dataset may have `flags: [{code, label?, count}]`: one entry per code used by its observations, with the
  source's label and how many values carry it. Absent when no value has a flag. `label` is absent when the source did
  not describe the code: the value keeps the bare code and the build report has a `source.flag_unknown` warning (the
  dataset is then `partial`), never a dropped flag.
- No `schemaVersion` bump: both fields are optional and older readers ignore them.
- The web app shows a flag in words next to the value (Explore and municipality tables, map tooltips, place dossier,
  entity panel), with the code in the hover text and a legend under tables; CSV exports get `flag` and
  `flag_meaning` columns. Flags use neutral colours: they say how final a value is, not whether it is better or worse.
- Derived datasets (ADR-0012) do not inherit their inputs' flags yet; none of their inputs carries flags today.

## Amendment (2026-12-03): large datasets published per year
The municipal budget datasets reached 16–24 MB of JSON each (2.9 MB gzipped) and `src/UI/public/data` 189 MB. Every
new year would rewrite the whole file in git, and a reader downloads it in one piece. The owner chose to split per
year (option A of three: split, keep single files, move the data out of git).

- An observations file larger than 5 MiB (`ArtifactPublisher.SplitBytes`) is published as one file per year,
  `datasets/<id>/years/<yyyy>.json`, each an observations artifact of that year's rows (`datasetId`, `year`,
  `licence` when the dataset has one, `columns`, `rows`) **without** the dataset's version, so a year whose rows did
  not change keeps its bytes. Every period starts with its four-digit year (checked; otherwise the build fails).
- `observationsPath` stays `datasets/<id>/observations.json`, which then holds a manifest: `datasetId`, `version`,
  `licence?`, `columns` and `parts: [{year, path, observationCount, hash}]` and no `rows`. `hash` is the first 8 hex
  digits of the SHA-256 of the part's bytes; the web app adds it as `?v=` so a browser cache never mixes two builds.
- The version is still the hash of all rows, so splitting changes no version. Yearly files a dataset no longer has
  are deleted; a dataset that fits one file again loses its `years/` folder. The build report says when a dataset was
  split (`observations.split`, info).
- No `schemaVersion` bump: smaller datasets are unchanged, and an older reader fails loudly on a manifest (no `rows`)
  rather than showing wrong numbers. The pipeline (derived datasets) and the web app read both forms; the web app
  loads the yearly files in parallel and joins them, refusing a part whose dataset, columns or row count do not match
  the manifest. The dataset page's JSON download is the joined file.
- Views load only the years they show (same day, owner: "start loading only the years a view needs"). The manifest
  also carries `coverage`: indicator id → geographic level → the sorted periods with at least one value, so a view
  lists its periods before loading a row. The web app's `ObservationStore` then loads one year for a map, a table or
  a correlation axis; for a place's dossier, the years of each indicator's latest row of the place, in one go; all
  years only for a time series (Explore's place panel, Analytics compare). A dataset published as one file is always
  loaded whole. For the dossier the manifest carries `earlier`: indicator id → year → the places whose last row is in
  that year, before the indicator's last year (every other place with a row has it in the last year). A first
  version searched back a year at a time where the place had no value; for sparse indicators (TEMPO lists only the
  communes that have a sanatorium) that walked back through all 31 years of `ro-health-units-uat` (78 MB, too slow
  for the e2e suite), so the search was replaced by `earlier` (20 KB gzipped for health units, empty for most
  datasets). `coverage` and `earlier` are in the manifest only, so versions and yearly files keep their bytes.

## Amendment (2026-12-03): series breaks from source flags
Trend charts should show where a series breaks, without the web app knowing what any source's codes mean. Eurostat's
code list (Obs_status, https://ec.europa.eu/eurostat/web/main/data/database, checked 2026-12-03) defines
`b` = "break in time series"; `ro-gdp-nuts3` carries it on 42 values (GDP per inhabitant, 2012, every county; the
first year of each county's series).

- A catalog flag may have `seriesBreak: true`: the source's code list defines the code as a break in the time series.
  Absent otherwise. The pipeline sets it (`DatasetDraft.SeriesBreakFlags`; Eurostat: `EurostatFlags.SeriesBreak`).
  No `schemaVersion` bump: the field is optional and older readers ignore it; observations and versions are unchanged.
- The web app draws a dashed vertical line labelled "Break in series" at each period where a shown value carries such
  a flag, says "Break in series (<source's label>)" in the tooltip and under the chart. It also marks every flagged
  point with a diamond and names its flag in the tooltip, in the compare table and on dashboard key figures.
- Eurostat's regional accounts metadata (reg_eco10_esms, §15.2) says only that a break not yet revised away is shown
  by the flag "b"; it does not explain this one, so the app says what the flag says and nothing more.
- Derived datasets still do not inherit their inputs' flags (owner decision pending).

## Amendment (2026-12-03): coverage-gap flags (ADR-0027)
- A catalog flag may have `coverageGap: true`: its values only record that the source has nothing for the place
  where coverage is incomplete ("none mapped in OpenStreetMap", Locatrix's code `unmapped`). The value is kept; the web
  app leaves it out of colour classes, ranks and correlations and draws it hatched. Optional: no `schemaVersion` bump.
- A flag's code may be Locatrix's own when the source has none; the notes and the label say what it means.
- Derived datasets carry a flag only when the ratio names it (`RatioDefinition.CarriedFlags`); other input flags are
  reported as `derived.flags-not-carried` (info). Inheriting flags in general is still an open owner decision.

## Note (2026-12-04): credits as optional top-level members (ADR-0025 amendment)
- Observations files (single file, manifest, yearly part) and overlay GeoJSON may carry `attribution`, `licence?`,
  `sources`, `contents` and `disclaimer` between their leading members (`datasetId`, `version` or `year`; GeoJSON
  `type`) and the data. Optional: older files have only an own licence's `licence` (ADR-0018) or nothing, and readers
  ignore members they do not know. No `schemaVersion` bump. The own `licence` is now `{id, name, url}` (the source
  entries keep `commercialUse`).
- The dataset `version` hash covers the credits and the rows (a credit change is a content change); splitting into
  yearly files still changes no version, and a yearly file keeps its bytes while its rows and the credits do not change.

## Amendment (2026-12-04): place files (ADR-0037)
- A new artifact kind, `places/<CC>/<level>/<id>.json`, one per place at every level, written by the `places` step from
  the published observations (never from a source); the catalog's optional `countries[].places` (`{path, levels}`)
  points to them. Optional for readers: no `schemaVersion` bump. Each file has its own `version` (hash of the file
  without it) and keeps it while its content is unchanged.

## Amendment (2026-12-10): split at 1 MiB
The place page's Overview map colours one year of one indicator at the place's level. Its default, population per
municipality (`ro-population-uat`, 35 years), was a single 5.2 MB file (641 kB gzipped), just under the 5 MiB split, so
every place page downloaded all 35 years to draw one. `SplitBytes` is now 1 MiB: 56 more datasets are published per
year, and a map, the Overview's or Explore's, loads only the year it shows (about 20 kB gzipped for that one). No
contract change: the web app and the pipeline read both forms since 2026-12-03, and splitting changes no version.
