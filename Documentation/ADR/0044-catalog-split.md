# ADR-0044: Catalog split (a small core, texts per language, details on demand)

**Status:** Accepted (owner, 2026-12-04; wave 13). Amends ADR-0009 (catalog) and ADR-0029 (catalog texts). The
`schemaVersion` numbers below were later unified by ADR-0063 (contract v4).

## Context
- `catalog.json` loads first on every page. Measured 2026-12-04: 1,438,160 B minified, 272,188 B gzip, of which
  Romanian `texts` 642,439 B, provenance 294,331 B (`notes` 159,681, `sourceUrls` 116,554), indicator descriptions
  132,418 B. An English page downloaded the Romanian texts; every page downloaded notes and URLs only the dataset
  page, About and downloads read.
- Rejected: minify only (−20 % raw, ~0 gzipped); one full catalog per language (data is served once for both,
  ADR-0026); one file per dataset (lists and search need every title at once).

## Decision
- `catalog.json` (compact): what lists, maps, search and the dashboard need. Provenance keeps `retrievedAt`,
  `sourceUpdatedAt`, `geographyEdition`.
- `catalog-details.json`: per dataset and overlay `{id, sourceUrls, notes}`, loaded on first need and cached.
- `catalog-texts/<lang>.json` (core part) and `catalog-texts/<lang>.details.json`: the translation table per language
  (ADR-0029); English loads none. A text used by both parts is in the core part only.
- Every file carries the build's `generatedAt`; the app refuses to mix builds (re-reads once with `?reload=`, then
  shows "the published data changed while the page was open").
- Pipeline: one in-memory record; `CatalogFiles` splits on write and reads back. Schemas in `schema/`.

## Consequences
- Measured after wave 13: English pages load 62,609 B gzip of catalog (23 % of the old 272,188 B; target ≤ 40 %),
  Romanian dashboard 146,650 B (53.9 %; target ≤ 55 %). Budgets: `catalogRaw`/`catalogGzip` in
  `e2e/performance-budget.json`.

## Amendment (2026-12-04, after wave 13; owner): indicator descriptions move to the details
- The Romanian dashboard reached 56.7 % after wave 13. Each indicator's `description` moves from the core to
  `catalog-details.json` (per dataset `indicators: [{id, description}]`) and `<lang>.details.json`; pages load it when a
  description is shown, not before first paint. `formula`, names and units stay in the core.
- After wave 14 (155 datasets, 1,105 indicators): Romanian dashboard 108,845 B (40.0 %), English pages 19.4 %.

## Amendment (2026-12-04, wave 15; owner): descriptions per dataset
- Explore loaded the whole details file for one description (+58 KB gzip English, +184 KB Romanian). Descriptions are
  also written to `catalog-descriptions/<dataset id>.json` (English) and `<dataset id>.<lang>.json` (only translations
  that differ; written for every dataset, empty when none differ, so no 404). One file per language was measured
  first and rejected (+54 % over the dashboard). The details keep the descriptions too (one source of truth).
- `lx-indicator-description` reads the dataset's file; only the dataset page, About and God's Eye's feature card load
  `catalog-details.json`.
- Measured: English Explore 148,289 → 53,734 B gzip (dashboard +0.9 %); Romanian Explore 328,567 → 110,271 B (+0.9 %).
