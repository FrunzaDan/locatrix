# ADR-0025: Credits in every download (sources, licences, computed values, disclaimer)

**Status:** Accepted (2026-12-03; owner default the same day: the ODbL line is included in Analytics CSVs)

## Context
Downloads left the page that shows attribution. A file passed on without its sources breaks CC BY and ODbL attribution
terms and the "no invented numbers" rule. Some datasets have their own licence (ODbL); the rest carry each source's.

## Decision
- One pure function builds the credits for any set of datasets, overlays and boundary levels
  (`download-credits.ts`): own licence first, each source once (publisher, URL, attribution, licence), computed-value
  notes, and the same disclaimer text as `lx-data-disclaimer`.
- **CSV**: the table first (header on line 1), then note rows whose first cell is `#` (dropped by `comment='#'`).
  Rejected: a header block (breaks header detection), per-row columns (+200–370 chars on up to 1.8 M rows), a sidecar.
  The place CSV, which mixes datasets, also has a per-row `licence` column.
- **JSON/GeoJSON**: top-level `attribution`, `licence` (one own licence), `sources[]`, `contents[]`, `disclaimer`
  before the data (RFC 7946 foreign members).
- Explore CSVs add `verdict` / `verdict_meaning` for directed indicators (ADR-0015).

## Consequences
- Every download traces to its sources; Excel limits handled below.

## Amendments
- **2026-12-03, CSVs longer than Excel opens.** Excel stops at 1,048,576 rows (`EXCEL_MAX_ROWS`); the longest dataset
  CSV has 1,812,758 rows. The dataset page warns and offers "Part n of m" downloads, each with all credits.
- **2026-12-04, credits in the published files.** Every observations file (single, manifest, yearly part) and overlay
  GeoJSON carries the credit members before the data (`PublishedCredits`); the version hash covers them; a missing
  source is `credits.source_unknown`. English only: one set of files serves both languages (ADR-0026), and the app
  writes its own credits in the page language when needed. ~0.7–3.5 KB per file.
- **2026-12-04, wave 10, boundaries, entities and tiles.** Boundary GeoJSON and `entities.json` (contents type
  `geography`) carry the credits; `*.pmtiles` metadata gets `attribution` (TileJSON 3.0.0 key).
