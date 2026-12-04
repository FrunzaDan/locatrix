# Geography and country packs

## What it is

How places are matched, identified and tiled (ADR-0003), and how a country is added (ADR-0032).

## How it works

- Countries: `Countries/ICountryPack` (code, name, geography loader, boundary sources per level, level words, featured,
  categories, catalog entry, spec/translation folders); `Countries/RO/RomaniaPack` holds SIRUTA, aliases, the county,
  development region and UAT boundary builders and `RomaniaCatalogContent`. Development regions (NUTS 2, ADR-0035):
  `DevelopmentRegions` (8, from the counties' NUTS codes), polygons = `CoverageUnion` of the simplified counties
  (`RegionBoundaryBuilder`; an invalid union is redone with `GeometryFixer` + overlay union and reported). `PipelineRunner` loops over the packs (DI); generic code names
  no country. A builder for a non-first country implements `ICountrySpecific`. New country: `Countries/<CC>/` + one DI line.
- `GeoMatcher`: exact code → normalised name → alias (the pack's) → `?` wildcard → unmatched (reported, never dropped).
- UAT id = `RO_<SIRUTA code>` (`SirutaRegister.UatId`), never SIRUTA's `LAU` column (malformed for 3 UATs, info
  `geo.lau_code`); `FormerUatIds` keeps ids published before (ADR-0023); a malformed id fails the geography step.
- NFD normalisation handles ş/ș, ţ/ț. SIRUTA via CKAN; fails unless 42 counties. Locality → UAT:
  `GeographyReference.MunicipalityOf` (matcher: `ByLocalCode`). UAT tiles: `BoundaryTiling` (zoom 0–10, coverage-simplified per zoom) +
  bounds file, published by `PublishBoundaryTiles` only when code, geography or its source files changed (ADR-0034). Boundaries: one step per level; a failed level keeps its file. Simplify
  a level with `CoverageSimplifier`; repair source polygons with `GeometryFixer` first and report it.
