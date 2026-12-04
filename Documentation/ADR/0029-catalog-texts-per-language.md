# ADR-0029: Catalog texts per language: one translation table, written by the pipeline, applied when loaded

**Status:** Accepted (2026-12-03). Agent X of wave A (Romanian localisation); builds on ADR-0026.

## Context
ADR-0026 translates the app's own words at build time, but most of what a reader sees comes from `catalog.json`:
dataset and indicator names, descriptions, units, notes, flag labels, overlay titles, property names, value-band and
category labels, source names and attributions, level names. They are written in English by the .NET builders, some
generated per build (counts, years, file names). The Romanian build must show them in Romanian, or in the source's own
Romanian where it publishes some, with formal wording, ș/ț with a comma below and „…” quotes. Status task 4 also
moves the level plurals and the dashboard's featured indicators from `environments/country-content.ts` into the
catalog, and Romanian counts need three forms (1 județ, 3 județe, 20 de județe).

## Options
1. **Per-language objects in every text field** (`title: {en, ro}`): the shape of ~2,400 fields changes, a schema
   bump, every reader (app, scripts, downloads) changes, and texts repeated across datasets are stored many times.
2. **Parallel fields** (`titleRo`, `descriptionRo`, …): additive, but one field per text and language, every model
   and the app's types grow, and a third language means another round.
3. **One translation table** (chosen): `catalog.texts: { "<lang>": { "<English text>": "<translation>" } }` next to
   the English fields. Additive and optional, so `schemaVersion` stays 1 (older readers ignore it; `database.md`
   rule). A note repeated by 40 datasets is translated and stored once. The English stays the key and the fallback.

## Decision
- **Contract** (optional members, absent in older catalogs): `texts` as above, only translations that differ from the
  English; `categories: [{id, name}]`; `GeoLevelInfo.plural` and `GeoLevelInfo.counts` per language and CLDR plural
  category with `{n}` (per language because the categories differ: en one/other, ro one/few/other);
  `CountryInfo.featured: {kpis: [{datasetId, indicatorId, label, lag}], rankings: [{…, title, mode, lag?}]}`, each
  checked against the catalog (warning `catalog.featured_missing`, left out).
- **Translations are configuration, not code**: `Locatrix.BusinessLogic/Localisation/<lang>/*.json`, embedded in the
  assembly. Each file says its `origin`: `locatrix` (our wording) or `source` with `from` (the publisher's own
  Romanian, verbatim, cedillas included). Exact entries, plus `patterns` (ours only) for texts a builder generates:
  `{x}` verbatim, `{x:n}` a number in the language's separators, `{x:nd}` plus Romanian "de" (last two digits 20–99
  or 00), `{x:t}` translated recursively, `{x:ls}`/`{x:lc}` lists. A pattern applies only when every part has a
  translation; patterns are tried in file order. Duplicates, unknown origins and mismatched placeholders stop the
  build. Text without letters (codes, years) reads the same in every language.
- **Pipeline step `catalog-texts`** (kind `texts`) localises the final catalog on every build, `--only` included:
  one warning `text.untranslated` per text without a translation (English shown), and an info line with the counts by
  origin. A test fails while a published text has no Romanian.
- **Unit codes** `percent` and `persons` are compared by the app and worded by `utils/format.ts`: never translated.
- **The app** applies the table once when the catalog loads (`StaticDataSource.catalog()` → `utils/catalog-text.ts`,
  the same fields as `CatalogLocaliser.Texts`), so components never see two languages. `CatalogStore` adds
  `levelCount`, `categoryName`, `featured` and `dashboard`; a deployment's own plurals still win (owner, for now).

## Consequences
- One catalog serves every language (ADR-0026: data served once); the Romanian table adds ~0.3 MB to `catalog.json`.
- A new dataset or note needs its Romanian in the same change, or the build report and the test name it.
- Rewording an English text orphans its translation (a warning, not a wrong text). Downloads keep English notes.
- The translations are ours unless marked; a native-speaker review of `Localisation/ro/` is welcome.
