# ADR-0025: Credits in every download and published file

**Status:** Accepted (2026-12-03)

## Decision
- One pure function builds the credits for any set of datasets, overlays and boundary levels
  (`download-credits.ts`): own licence first, each source once (publisher, URL, attribution, licence), computed-value
  notes, and the disclaimer.
- **CSV**: the table first (header on line 1), then note rows whose first cell is `#`. The place CSV, which mixes
  datasets, also has a per-row `licence` column. A CSV over Excel's 1,048,576 rows is offered in parts, each with all
  credits.
- **JSON/GeoJSON**: top-level `attribution`, `licence`, `sources[]`, `contents[]`, `disclaimer` before the data.
- **Published files**: every observations file, overlay GeoJSON, boundary GeoJSON and `entities.json` carries the
  same credit members (English; the version hash covers them); a missing source is `credits.source_unknown`.
  `*.pmtiles` metadata carries `attribution`.
- **Place files** (amended 2026-12-21, ADR-0094): `attribution`, `licence`, `sources` and `disclaimer` are in every
  place file; the `contents` list is once per country and named by it. The app's JSON download holds the full list.
