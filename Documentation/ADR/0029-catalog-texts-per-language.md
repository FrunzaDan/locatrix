# ADR-0029: Catalog texts per language: one translation table, written by the pipeline, applied when loaded

**Status:** Accepted (2026-12-03). Builds on ADR-0026. Catalog split later by ADR-0044.

## Context
Most text a reader sees comes from the catalog (dataset and indicator names, notes, flag labels, units, sources), written
in English by the builders, some generated per build. Romanian needs formal wording with ș/ț and three plural forms.
Per-language objects in every field (schema bump) and parallel fields (`titleRo`) were rejected.

## Decision
- **Contract** (optional): `catalog.texts: {"<lang>": {"<English text>": "<translation>"}}`, only differing
  translations; `categories: [{id, name}]`; `GeoLevelInfo.plural` and `counts` per language and CLDR plural category;
  `CountryInfo.featured` checked against the catalog (`catalog.featured_missing`).
- **Translations are configuration**: `Localisation/<lang>/*.json`, embedded. Each file states its `origin`:
  `locatrix` (ours) or `source` (the publisher's Romanian, verbatim). Exact entries plus `patterns` for generated
  texts; duplicates or mismatched placeholders stop the build.
- **Step `catalog-texts`** localises the catalog every build; `text.untranslated` per missing text; a test fails while
  any published text lacks Romanian.
- Unit codes `percent` and `persons` are worded by the app, never translated.
- **The app** applies the table once when the catalog loads, so components never see two languages.

## Consequences
- One catalog serves every language; a new text needs its Romanian in the same change.
- Rewording an English text orphans its translation (a warning). Downloads keep English notes.
