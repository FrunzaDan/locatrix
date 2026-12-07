# ADR-0063: Artifact contract v4: country-neutral codes, versions everywhere, prefixed ids, country content as data

**Status:** Accepted (owner, 2026-12-06: one planned break, old links kept through aliases). Amends ADR-0009,
ADR-0023, ADR-0033 and ADR-0043.

## Context
- `GeoCodes` has a `siruta` member (Romania's register) in the contract; a second country needs another scheme.
- Only the catalog carries `schemaVersion`; observations, place files, entities and overlays do not, so a reader
  cannot refuse a file it does not understand.
- Overlay ids are inconsistent (`earthquakes`, `osm-schools`, `ro-rivers`) while dataset ids all start with `ro-`.
- The web app still holds ~150 Romanian dataset ids in `environments/country-content.ts` and
  `correlation-templates.ts`, so new data or a new country means an app release.

## Options
1. Additive changes only (keep `siruta`, unprefixed ids). 2. **One batched break, catalog `schemaVersion` 4, with
   aliases so old links keep working.**

## Decision
- Option 2, in one release: `codes: [{scheme, value}]` (schemes from the pack: siruta, nuts, lau, …) and `GeoMatcher`
  indexed by scheme; `schemaVersion` on every artifact kind, checked by the app; every country-scoped id starts with
  `<cc>-` (overlays renamed, `formerIds` on datasets and overlays, resolved by the app in URLs, scenes and embeds);
  country content (dashboard KPIs and rankings, level words, correlation examples with `{en, ro}` texts) moves to
  `Countries/<CC>/Content/` and is published as `content/<CC>.json`, every id checked by the build as scenes are.
- Readers keep reading v3 for one release (`CatalogFiles.Read`, the app's data source).

## Consequences
- The app holds no dataset id; a second country is a pack plus one module line. Shared links with old overlay ids
  still open (aliases). Runs after the structural waves, as its own wave.

## As built (wave M5, 2026-12-06)
- **Versions:** one `ContractVersion.Current = 4` for every kind (they move together; per-kind constants stay as
  aliases); the schemas require `schemaVersion` `const 4`. For one release readers also take the version before:
  catalog files 3, kinds that had their own number (checks, links, changelog, build inputs, representation,
  timetables) 1, the others no version; content is new in v4, so only 4. Anything else is refused: the pipeline
  rebuilds a kept file of another contract; the app shows "the data is newer/older than the app" (`DataVersionState`).
- **Codes:** `codes: [{scheme, value}]` in the pack's order, only schemes with a value; `ICountryPack.CodeSchemes` and
  `LocalCodeScheme` (Romania: `RomanianCodes`, `siruta` first); `GeoMatcher.ByCode(scheme, value, level)`. The app maps
  a v3 codes object to the list.
- **Ids:** 11 overlays renamed to `<cc>-…` (generic modules take the prefix from the pack via `CountryIds.Of`). The
  five OSM point layers end in `-points` (`ro-osm-schools-points` …) because `ro-osm-schools` and two others are
  point-count dataset ids, and datasets and overlays share one step-id namespace. `StepIdRules` checks at start-up:
  the country prefix, one id per entry, former ids neither current nor repeated. `formerIds` come from
  `ICountryPack.FormerIds` (omitted when empty); after the catalog is published, `FormerFolders` deletes the old
  folders. A renamed entry is not kept as retired (exception to ADR-0034): the changelog records it as changed. The app
  resolves former ids in one place (`core/ids/former-ids.ts`); a route guard rewrites links on explore, God's Eye,
  analytics, the embed and dataset pages with `replaceUrl`; scenes resolve through `scene-url.ts`.
- **Live feeds:** `LiveLayerInfo.feed` (`usgs-geojson`) chooses the web adapter; `kind` stays the drawing kind.
- **Content:** `Countries/<CC>/Content/{dashboard,correlations,groups}.json` with closed schemas; texts `{en, ro}` (419
  moved from code and XLIFF, all matched). The `content` step checks every dataset, indicator, level and period against
  the build's catalog, leaves a bad entry out and reports it (`content.invalid`), and publishes `content/<CC>.json`
  (start-up: level plurals, coverage labels, collation, KPIs, rankings) and `content/<CC>.examples.json` (correlation
  and group examples, loaded only on those tabs); the catalog names the first in `countries[].content`. The app holds
  no dataset id (ESLint `NO_COUNTRY_IDS`); the catalog's `featured` stays for v3 readers.
- Wave 20a (2026-12-06): live layer ids carry the prefix too (`usgs-earthquakes` → `ro-usgs-earthquakes`, optional
  `LiveLayerInfo.formerIds`, `live=` rewritten by the web's `former-ids.ts`). Amended by ADR-0065: examples per language,
  no catalog `featured` ("`featured` stays for v3 readers" now means reading v3 files only).
