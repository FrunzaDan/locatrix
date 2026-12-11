# ADR-0065: Contract v4 amended before its first release: examples per language, no catalog `featured`

**Status:** Proposed (wave 20, 2026-12-06; owner's go "go with your recommendations"). Amends ADR-0063.

## Context
- Contract v4 was built locally but unreleased (the pinned bundle was still v3).
- `content/RO.examples.json` (140 kB) held both languages, so each Analytics tab read the other language too.
- The catalog's `countries[].featured` repeated `content/<CC>.json`'s KPIs and rankings.
- A contract v5 for this was rejected: readers would accept v3–v5 until the next release.

## Decision
- Amend v4 while nobody holds v4 data: `content/<CC>.examples.<lang>.json` per app language (named by
  `content/<CC>.json`; the step deletes other `content/<CC>.examples.*`), and no `featured` in the v4 catalog. The v3
  reading path is unchanged.
- One reader seam for headline indicators: `CatalogStore.featured()` reads the content's KPIs and rankings (v3: the
  catalog's). A missing headline indicator is `content.invalid`.

## Consequences
- As built (wave 20a): `RO.examples.{en,ro}.json` 77 / 86 kB raw (16.6 / 18.8 kB gzip); the 3D correlation tab loads
  17.8 kB less gzip.
