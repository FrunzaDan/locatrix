# ADR-0065: Contract v4 amended before its first release: examples per language, no catalog `featured`

**Status:** Proposed (wave 20, 2026-12-06; owner's go "go with your recommendations", plan question 1 assumed).
Amends ADR-0063.

## Context
- Contract v4 (ADR-0063) is built locally but has never been released: the pinned data bundle is still v3
  (`data-2026-12-05T06-44-53Z`), and readers accept v3 and v4.
- `content/RO.examples.json` (140 kB) holds every example text in both languages (`{en, ro}`), so each Analytics tab
  that loads examples reads the other language too (~30 kB measured in wave M5's budget notes).
- The catalog's `countries[].featured` (KPIs and rankings) repeats `content/<CC>.json`'s `kpis` and `rankings`; ADR-0063
  kept it only for v3 readers. The web reads it in one place, `CatalogStore.featured()` (and `dashboard()` from it).

## Options
1. **Amend v4 while it is unreleased:** `content/<CC>.examples.<lang>.json` per app language (`content/<CC>.json`
   names them), the catalog without `featured`; `CatalogStore.featured()` reads the content's KPIs and rankings.
2. A contract v5 with the same changes: readers would accept v3, v4 and v5 until the next release.
3. Leave both.

## Decision
- Option 1. Nobody holds v4 data but this machine, so no reader ever sees the old v4 shape; the reader window stays
  v3–v4. The v3 reading path is unchanged (a v3 catalog still has `featured`, a v3 bundle has no content files).

## Consequences
- The next data release (`tools/data/pack.sh`, the owner's) publishes the amended v4.
- One reader seam for headline indicators (`CatalogStore.featured()`); new code never reads `country.featured`.

## As built (wave 20a M3, 2026-12-06)
- `content/RO.examples.{en,ro}.json` (77 kB / 86 kB raw; 16.6 / 18.8 kB gzip) replace `RO.examples.json` (140 / 34 kB);
  the content step deletes any other `content/<CC>.examples.*`. The 3D correlation tab loads 63 kB less raw, 17.8 kB
  less gzip. `CatalogStore.featured()` = `featuredOf(content dashboard)` (v3: the catalog's); the catalog signal waits
  for the content. `catalog.featured_missing` is gone: a missing headline indicator is `content.invalid`.
