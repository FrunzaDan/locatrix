# ADR-0029: Catalog texts per language: one translation table, written by the pipeline, applied when loaded

**Status:** Accepted (2026-12-03). Catalog split by ADR-0044.

## Decision
- Contract: per-language tables `{"<English text>": "<translation>"}`, only differing translations.
- Translations are configuration (`Localisation/<lang>/*.json`), each file stating its `origin`: `locatrix` (ours) or
  `source` (the publisher's Romanian, verbatim). Exact entries plus `patterns` for generated texts; duplicates or
  mismatched placeholders stop the build.
- Step `catalog-texts` localises every build; `text.untranslated` per missing text; a test fails while any published
  text lacks Romanian. A new text needs its Romanian in the same change.
- The app applies the table once when the catalog loads, so components never see two languages.
