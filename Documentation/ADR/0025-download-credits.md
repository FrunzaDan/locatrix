# ADR-0025: Credits in every download (sources, licences, computed values, disclaimer)

**Status:** Accepted (2026-12-03; within status.md next task #1, "check that CSV/JSON downloads carry attribution and
licence"; owner default of the same day: the ODbL line is included in Analytics CSVs)

## Context
Downloads (dataset CSV/JSON, Explore table CSV and GeoJSON, place dossier CSV, Analytics compare and correlation CSVs,
God's Eye overlay GeoJSON) left the page that shows the attribution. A file passed on without its sources breaks the
CC BY and ODbL attribution terms and the "no fake analytics" rule (every figure traces to a cited source). Some
datasets have their own licence (ODbL for OSM-derived ones, ratios inherit it); the rest carry each source's licence.

## Options
1. CSV: (a) a header block of comment lines above the table, (b) attribution and licence columns on every row,
   (c) a sidecar file, (d) the table first, then note rows.
2. JSON/GeoJSON: (a) a wrapper object, (b) top-level members next to the data (RFC 7946 allows foreign members).

## Decision
- One pure function builds the credits for any set of datasets, overlays and boundary levels
  (`utils/download-credits.ts`): the own licence first (ODbL included), each source once with publisher, URL,
  attribution and licence, the computed-value notes (formulas, sums at a level, level names from the catalog), and the
  disclaimer text that `lx-data-disclaimer` shows (same function, same words).
- CSV (1d): the header stays on line 1, so spreadsheet tools, pandas and R detect it; the credits follow as rows
  whose first cell is a bare `#` (`toCsv(header, rows, notes)`), which `comment='#'` / `comment.char='#'` drop.
  (a) breaks header detection, (b) adds 200–370 characters to each of up to 1.8 M rows, (c) is not possible from one
  browser download. The place dossier CSV, which mixes datasets on each row, also has a per-row `licence` column.
- JSON/GeoJSON (2b): top-level `attribution` (joined with " · "), `licence` (when there is exactly one own licence),
  `sources[]`, `contents[]` (what the file holds and its computed notes) and `disclaimer`, before the data. The
  dataset JSON download is the joined observations with these members first. The God's Eye overlay link fetches the
  layer and adds them; "save link as" still gives the published file.

## Consequences
- Excel stops at 1,048,576 rows (decided in the 2026-12-03 amendment below). The JSON download keeps the credits at
  the top.
- Published files themselves (overlays, observations) carry credits only where the pipeline already writes them (OSM
  layers); writing them into every artifact would be a pipeline change (open; done in the 2026-12-04 amendment below).
- Flags: dataset CSVs carry `flag`/`flag_meaning`; the compare CSV adds a flag column per place when the source flags
  a compared value. Explore's table CSVs add `verdict` (better/worse/same) and `verdict_meaning` ("Better than
  Romania") when the indicator has a direction, as the table and the map's colours say (ADR-0015; owner, 2026-12-03).

## Amendment (2026-12-03): CSVs longer than Excel opens

Excel opens at most 1,048,576 rows ("Excel specifications and limits", Microsoft) and drops the rest without a
message, so the trailing `#` notes go with part of the data. Measured on the published data (rows = data rows): the
full-dataset CSV reaches 1,812,758 (`ro-health-units-uat`, 31 yearly files; next 468,582), while the other CSVs are
bounded by the geography or the catalog: Explore/God's Eye table and correlation ≤ 3,181 (municipalities), compare
≤ 89 (periods), dossier ≤ 442 (indicators).

- Options: (a) a warning next to the button, (b) the credits as a separate `-credits.txt`, (c) parts that each fit
  and each carry the notes. A leading `#` block stays rejected (header detection, Option 1a).
- Decision: (a) + (c). The limit is one constant, `EXCEL_MAX_ROWS` in `utils/export.ts` (`csvSize`, `csvParts`). The
  dataset page computes the size before loading (catalog `observationCount` + header + notes); when it does not fit
  it says so next to the CSV button (`aria-describedby`) and offers "Part n of m" buttons. The CSV button still gives
  the whole file (pandas and R read it all). Each part is the header, its slice, a note naming the part and rows,
  then all the credits; the part is built from the loaded rows and an error is shown if they no longer match the
  catalog's count. `downloadCsv` returns the size and the files written, and splits on its own any other CSV that
  would not fit (a guard; none can today).
- Why: (c) is the only option where an Excel user gets all the data and the credits; (a) alone still loses data;
  (b) leaves the data cut and can be separated from the file. One click per part avoids the browser's
  multiple-downloads prompt.

## Amendment (2026-12-04): credits in the published files

A published file fetched directly (a script, "save link as", a copy passed on) left its sources behind: only ODbL
artifacts carried `licence`/`attribution` (ADR-0018). Wave 7, agent Q2.

- **What**: every observations file (single file, the manifest of a per-year dataset and every `years/<yyyy>.json`
  part) and every overlay `features.geojson` carries the JSON download's members (Decision, 2b) at the top level, before
  the data: `attribution`, `licence` (only with an own licence, as `{id, name, url}`), `sources[]` (`{id, name,
  publisher, url, attribution, licence: {id, name, url, commercialUse}}`), `contents[]` (one entry: `{type: "dataset" |
  "overlay", id, title, licence?, sources: [ids], computed?}`) and `disclaimer`. Order: `datasetId, version | year`,
  the credits, then `columns, rows` (or `columns, parts, coverage, earlier`); GeoJSON: `type`, the credits, `features`
  (RFC 7946 §6.1 foreign members). Tile archives (`*.pmtiles`) and boundary files are unchanged (open).
- **How**: `Publishing/PublishedCredits` builds them from the catalog's sources (`SourceRegistry`) and the draft exactly
  as `datasetCredit`/`overlayCredit` → `jsonCredits` do: each source once in the artifact's order, attributions joined
  with " · ", computed notes per indicator (formula; sums or values from smaller areas at the derived levels, by the
  catalog's level names), the disclaimer. Contract records in `Locatrix.Domain/Catalog/ArtifactCredits.cs` and
  `interfaces/catalog.ts` (`ArtifactCredits`). A source id missing from the registry is a warning
  (`credits.source_unknown`), never a silent gap. `PublishedCreditsTests` checks the wording against the app's English
  texts in `utils/download-credits.ts`, so a rewording on one side fails a test.
- **Versions**: credits are part of the hashed content. The version's hash is SHA-256 over the credits and then the rows
  (`ArtifactPublisher.ContentHash`); an overlay's was already over its GeoJSON bytes. A changed source, attribution,
  licence, title, note or disclaimer changes the files, so it changes the version (and each yearly part's `hash`, which
  the app puts in the part's `?v=`). Credits hold no dates, so a rebuild without changes writes the same bytes and keeps every version (checked
  with two `--only` runs). Every version changes once, on the first build with credits.
- **Language** (options: files in English with the app localising, or both languages in every file): **English only**.
  One set of files serves `/en/` and `/ro/` (ADR-0026) and English is the catalog's language and the key of
  `catalog.texts` (ADR-0029). Both languages were rejected: they double the credits in every file and part and would
  keep the Romanian notes and disclaimer in two places (the app's `datasets.ro.xlf`/`core.ro.xlf` and the pipeline's
  `Localisation/ro`). The downloads stay language-aware: the dataset JSON download and God's Eye's layer download reuse
  the file's members as published when the page is in English and the file credits the same artifact
  (`downloadCredits`), and write the app's own credits in the page's language otherwise (`/ro/`, or an older file
  without credits), replacing the file's members rather than adding a second set. CSVs are unchanged (built from the
  catalog as before). The pipeline's app name is `Locatrix` (production `APP_CONFIG.appName`).
- **Size**: about 0.7–3.5 KB per file (the sources' licence texts), e.g. `ro-population-nuts3` 21.5 → 22.2 KB, a
  yearly part of `ro-medical-staff-uat` 614 → 615 KB, `osm-pharmacies` +0.8 KB.
- Readers ignore the members: the pipeline's `ParseObservations` reads `columns`/`rows` only; the app's `joinParts`
  keeps the manifest's credits on the joined artifact. No `schemaVersion` bump (ADR-0009 note).

## Amendment (2026-12-04, wave 10): credits in boundary files, entities.json and tile archives

The 2026-12-04 amendment left boundary GeoJSON, `entities.json` and the `*.pmtiles` archives without credits (open).
Wave 10, agent Q.

- **Boundary GeoJSON** (`geo/<CC>/boundaries-<level>.geojson`): `type`, the credits, `features`, as the overlay GeoJSON.
  The entry is the app's `boundaryCredit`: `{type: "boundaries", id: <level>, title: "<catalog level name> boundaries",
  sources: [<the level's boundary source>]}`, no computed notes (the app's download has none either). The country
  packs still write the polygons; `ArtifactPublisher.PublishBoundaries` adds the members (`BoundaryCredits.Add`, a
  splice after `"type"`, so the features stay byte for byte; checked on the three published levels).
- **`entities.json`**: `countryCode, edition, source`, the credits, `entities`. A new contents type, `geography`
  (id = the country code, title "Places of <country>: ids, names, levels and codes"); the sources are the register's
  (`GeographyReference.SourceIds`, set by the pack: SIRUTA for Romania). The members are fields of the
  `GeographyArtifact` record, as in agent P's `PlaceArtifact`, so the schema and TS types are generated.
- **Tile archives** (boundary and overlay `*.pmtiles`): the metadata JSON gets `attribution` (the key TileJSON 3.0.0
  and map libraries use), the sources' attributions joined with " · " as in the credits' `attribution`
  (`PublishedCredits.AttributionOf`; boundaries: the level source's). Only attribution: the archive is binary and read by
  map libraries, the full credits live in the GeoJSON next to it.
- **Readers**: the app reads these files through `BoundaryCollection` / `GeographyArtifact`, which now extend
  `Partial<ArtifactCredits>` (older files have none); Explore's GeoJSON export builds its own credits and never spreads
  the boundary file, so no member is duplicated. Schemas: `BoundaryFeatureCollection` uses the shared credits part,
  `CreditContentType` adds `geography`.
- **Effects**: boundary files have no version; their bytes grow by 780–835 bytes, `entities.json` by 767 bytes, the
  UAT archive by 39 bytes. Overlay archives change bytes, so each tiled overlay's version changes once, on its next build.
