# Geography and country packs

## What it is

How places are matched, identified and tiled (ADR-0003), and how a country is added (ADR-0032).

## How it works

- Countries: `Core/Countries/ICountryPack` (code, name, geography loader, boundary sources per level, level words, featured,
  categories, catalog entry, spec/translation folders); `Countries/RO/RomaniaPack` holds SIRUTA, aliases, the county,
  development region and UAT boundary builders and `RomaniaCatalogContent`. Development regions (NUTS 2, ADR-0035):
  `DevelopmentRegions` (8, from the counties' NUTS codes), polygons = `CoverageUnion` of the simplified counties
  (`RegionBoundaryBuilder`; an invalid union is redone with `GeometryFixer` + overlay union and reported). The pipeline makes one geography, boundary-level and places step per pack (DI); generic code names
  no country (`CountryNeutralityTests`). New country: `Countries/<CC>/` + one DI line.
- Country content (ADR-0063): `ICountryPack.ContentFolder` (`Countries/RO/Content/`: `dashboard.json`, `correlations.json`,
  `groups.json`, texts `{en, ro}`, schemas in `Products/Content/`); the `content` step (`Products/Content`) checks every
  dataset, indicator, level and period against the build's catalog, leaves a bad entry out (error `content.invalid`) and
  writes `content/<CC>.json` (named by `CountryInfo.content`) and `content/<CC>.examples.json`.
- What global sources take from a country comes from its pack, through `BuildContext.Country` / `OverlayContext.Country`
  (phase 3, ADR-0032 amendment): `Adjective` (texts), `LowestLevelPolygons` (`ILowestLevelPolygons`: full-resolution
  polygons, their URL and cited source ids; RO: `UatBoundaryBuilder`), `OsmExtractUrl`, `FirmsCountryName`, `Basemap`
  (`BasemapArea`); GISCO's census-grid file is named by the pack's code. A builder serving one country implements
  `ICountrySpecific` (`StepContext.PackOf`); others run against the first pack.
- Points → lowest-level place: `Core/Geography/LowestLevelPlacing` (one `LowestLevelLocator` per country and build,
  shared; `AddPlace` writes `municipality` and `uat`). Sums up the levels: `LevelSums.Derive`
  (its `totalsSource`, the pack's `StatisticsOffice`, names the totals' source in the issue texts; wave 21).
- `GeoMatcher`: exact code → normalised name → alias (the pack's) → `?` wildcard → unmatched (reported, never dropped).
- UAT id = `RO_<SIRUTA code>` (`SirutaRegister.UatId`), never SIRUTA's `LAU` column (malformed for 3 UATs, info
  `geo.lau_code`); `FormerUatIds` keeps ids published before (ADR-0023); a malformed id fails the geography step.
- NFD normalisation handles ş/ș, ţ/ț. SIRUTA via CKAN; fails unless 42 counties. Locality → UAT:
  `GeographyReference.MunicipalityOf` (matcher: `ByLocalCode`). UAT tiles: `BoundaryTiling` (zoom 0–10, coverage-simplified per zoom) +
  bounds file, published by `PublishBoundaryTiles` only when code, geography or its source files changed (ADR-0034). Boundaries: one step per level; a failed level keeps its file. Simplify
  a level with `CoverageSimplifier`; repair source polygons with `GeometryFixer` first and report it.
- Codes (ADR-0063): `GeoEntity.codes` = `[{scheme, value}]` in the pack's `CodeSchemes` order, only with a value (RO:
  `RomanianCodes`: `siruta`, `nuts`, `lau`, `county-code`, `ocha-pcode`); `GeographyReference` refuses another order.
  `LocalCodeScheme` (RO `siruta`) feeds `ByLocalCode`/`MunicipalityOf`; `GeoMatcher.ByCode(scheme, value, level)` for
  the rest. Contract 3's object `{siruta, nuts, countyCode…}` maps to the list (camelCase → kebab-case) in the web reader.
