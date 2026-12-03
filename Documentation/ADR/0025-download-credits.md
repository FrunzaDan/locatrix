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
  layers); writing them into every artifact would be a pipeline change (open).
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
