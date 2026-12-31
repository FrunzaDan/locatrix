# Geography and country packs

Read when: a place name doesn't match, or you touch ids, boundaries, tiles or a country pack.
Last verified: 2026-12-25, 1c49b69d

## What it is

How places are matched, identified and tiled (ADR-0003), and how a country is added (ADR-0032).

## How it works

- `Core/Countries/ICountryPack`: code, name, geography loader, boundary sources per level, level words, categories,
  codes, link controls, twin basis, large cities, content folder. `Countries/RO/RomaniaPack`: SIRUTA, aliases, county/region/UAT
  boundary builders. New country: `Countries/<CC>/` + one line in `PipelineModules.All`; generic code names no country
  (`CountryNeutralityTests`). Global sources read what they need from the pack via `BuildContext.Country`
  (`LowestLevelPolygons`, `OsmExtractUrl`, `Basemap`, …); a one-country builder is `ICountrySpecific`.
- Development regions (NUTS 2, ADR-0035): 8, unions of the simplified counties (`RegionBoundaryBuilder`). A county's
  `parentId` is the country; `GeoEntity.memberOf` lists coarser places that wholly contain it besides its parent (its
  region, `DevelopmentRegions.WithRegions`); the app indexes it in `GeographyStore.children`.
- Country content (ADR-0063): `Countries/RO/Content/` (`dashboard.json`, `correlations.json`, `groups.json`,
  `gaps.json`, `distances.json`, …); the `content` step checks every id against the catalog, drops bad entries (`content.invalid`) and writes
  `content/<CC>.json` + `content/<CC>.examples.<lang>.json`.
- `GeoMatcher`: exact code → normalised name (NFD, ş/ș) → alias → `?` wildcard → unmatched (reported, never dropped).
  Old local-budget names: `LocalBudgetSpellings` (one UAT of the county must fit; info `geo.spelling`; a duplicate
  row for one UAT and year shows an alias is wrong). Development regions get population as the sum of their counties.
  Points → lowest-level place: `LowestLevelPlacing` (writes `uat` and `municipality`; `LowestLevelLocator` tests each
  polygon with `PointInAreaIndex`: what a prepared geometry's `Covers` answers, ~25 MB for the UAT polygons). Sums up the levels: `LevelSums.Derive`.
- UAT id = `RO_<SIRUTA>` (`SirutaRegister.UatId`), never SIRUTA's `LAU` column; `FormerUatIds` keeps old ids
  (ADR-0023). SIRUTA via CKAN; fails unless 42 counties.
- Codes: `GeoEntity.codes` = `[{scheme, value}]` in the pack's `CodeSchemes` order (RO: `siruta`, `nuts`, `lau`,
  `county-code`, `ocha-pcode`); `GeoMatcher.ByCode(scheme, value, level)`. Published in `geo/<CC>/codes.json`
  (`CountryInfo.codesPath`), not in `entities.json`; the web app does not read them.
- Centres: step `place-centres` writes `geo/<CC>/centres.json` (ADR-0105): per lowest-level place, the inhabited census cell closest on
  average to all residents. A place without one gets a point inside its area and the warning `place-centres.uninhabited`.
- Boundaries: one step per level; a failed level keeps its file. `GeometryFixer` repairs (reported),
  `CoverageSimplifier` simplifies. UAT tiles: `BoundaryTiling` (zoom 0–10) + `bounds-lau.json`, republished only when
  code, geography or source files change.
