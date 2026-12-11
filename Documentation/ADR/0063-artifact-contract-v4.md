# ADR-0063: Artifact contract v4: country-neutral codes, versions everywhere, prefixed ids, country content as data

**Status:** Accepted (owner, 2026-12-06: one planned break, old links kept through aliases). Amends ADR-0009,
ADR-0023, ADR-0033 and ADR-0043. Amended by ADR-0065 (before release) and ADR-0070 (additive members).

## Context
- `GeoCodes` had a `siruta` member (Romania's register) in the contract. Only the catalog carried `schemaVersion`, so
  a reader could not refuse a file it did not understand. Overlay ids were inconsistent (`earthquakes`,
  `osm-schools`, `ro-rivers`). The web app held ~150 Romanian dataset ids, so new data meant an app release.
- Additive changes only (keep `siruta`, unprefixed ids) were rejected in favour of one batched break.

## Decision
- **Versions:** one `ContractVersion.Current = 4` for every artifact kind; schemas require `schemaVersion` 4. For one
  release readers also take the version before (catalog 3; checks, links, changelog, build inputs, representation,
  timetables 1; others none). Anything else is refused: the pipeline rebuilds a kept file of another contract; the
  app shows "the data is newer/older than the app" (`DataVersionState`).
- **Codes:** `codes: [{scheme, value}]` in the pack's order (`ICountryPack.CodeSchemes`, `LocalCodeScheme`; Romania
  `siruta` first); `GeoMatcher.ByCode(scheme, value, level)`.
- **Ids:** every country-scoped id (datasets, overlays, live layers) starts with `<cc>-`. The five OSM point layers end
  in `-points` because datasets and overlays share one step-id namespace. `StepIdRules` checks prefixes and former ids
  at start-up; `formerIds` come from `ICountryPack.FormerIds`. A renamed entry is recorded as changed, not retired
  (exception to ADR-0034). The app resolves former ids in one place (`core/ids/former-ids.ts`); a route guard
  rewrites old links with `replaceUrl`.
- **Live feeds:** `LiveLayerInfo.feed` chooses the web adapter; `kind` stays the drawing kind.
- **Content:** `Countries/<CC>/Content/{dashboard,correlations,groups}.json` (closed schemas, texts `{en, ro}`); the
  `content` step checks every id against the build's catalog, leaves a bad entry out (`content.invalid`) and publishes
  `content/<CC>.json` (level words, coverage labels, collation, KPIs, rankings) and the examples files (ADR-0065). The
  app holds no dataset id (ESLint `NO_COUNTRY_IDS`).

## Consequences
- A second country is a pack plus one module line; shared links with old ids still open.
