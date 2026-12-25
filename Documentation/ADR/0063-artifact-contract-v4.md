# ADR-0063: Artifact contract v4: country-neutral codes, versions everywhere, prefixed ids, country content as data

**Status:** Accepted (owner, 2026-12-06). Amends ADR-0009, ADR-0023, ADR-0033 and ADR-0043. Includes ADR-0065
(examples per language, no catalog `featured`) and ADR-0070 (additive optional members).

## Decision
- **Versions:** one `ContractVersion.Current = 4` for every artifact kind; schemas require `schemaVersion` 4. Readers
  also take the version before for one release; anything else is refused: the pipeline rebuilds a kept file of another
  contract; the app shows "the data is newer/older than the app" (`DataVersionState`).
- **Additive optional members** need no version bump: optional, absence means "none", nullable and omitted when null,
  not in the schema's `required`; readers treat missing as none and ignore unknown members; the release notes name the
  member. A changed, renamed or removed member, one that changes another's meaning, or a new required member needs a
  new version. Every addition is listed in `ai_docs/pipeline/artifact-contract.md`.
- **Codes:** `codes: [{scheme, value}]` in the pack's order (`ICountryPack.CodeSchemes`, `LocalCodeScheme`);
  `GeoMatcher.ByCode(scheme, value, level)`.
- **Ids:** every country-scoped id (datasets, overlays, live layers) starts with `<cc>-`; datasets and overlays share
  one step-id namespace. `StepIdRules` checks prefixes and former ids at start-up; `formerIds` come from
  `ICountryPack.FormerIds`. A renamed entry is recorded as changed, not retired (exception to ADR-0034). The app
  resolves former ids in one place (`core/ids/former-ids.ts`); a route guard rewrites old links with `replaceUrl`.
- **Live feeds:** `LiveLayerInfo.feed` chooses the web adapter; `kind` stays the drawing kind.
- **Content:** `Countries/<CC>/Content/*.json` (closed schemas, texts `{en, ro}`); the `content` step checks every id
  against the build's catalog, leaves a bad entry out (`content.invalid`) and publishes `content/<CC>.json` and
  `content/<CC>.examples.<lang>.json` (one per app language). Headline indicators come only from the content's KPIs
  and rankings (`CatalogStore.featured()`); the catalog has no `featured`. The app holds no dataset id (ESLint
  `NO_COUNTRY_IDS`).
