# ADR-0032: Country packs: each country's geography, boundaries and catalog content behind one interface

**Status:** Accepted (2026-12-04). Agent P of wave 8 (roadmap workstream B, item 3).

## Context
Romania was hard-coded in the generic pipeline: `PipelineRunner` called `RomanianGeographyLoader` and the two
Romanian boundary builders by name, `GeographyReference` always built its matcher with `RomanianGeoAliases`,
`ArtifactPublisher.RomaniaCountryInfo` wrote the only catalog country entry (name "Romania") and the credits took
their level names from `RomaniaCatalogContent`, which lived in `Publishing/`. A second country (Milestone 3) would have
meant editing the runner, the publisher and the geography classes. The web app already reads the country from the
catalog (ADR-0029), so only the pipeline was in the way.

## Options
1. **Configuration only** (a JSON file per country: code, name, levels, featured). Covers the words, not the code a
   country needs: its national register parser, its id checks, its boundary sources. Rejected as the whole answer.
2. **A country switch in the runner** (`if code == "RO"`). Every country edits generic code. Rejected.
3. **One interface per country, registered in DI** (chosen). Generic code loops over the packs and never names a
   country; a country's code and data live in `Countries/<CC>/`.

## Decision
- `Countries/ICountryPack.cs` (generic): `ICountryPack` gives the code and name, `LoadGeographyAsync` (the national
  register → `GeographyReference`, with the country's checks and name aliases), `Boundaries` (one `IBoundarySource`
  per level, in build order; `FramesCountry` marks the level whose bbox is the country's), `Levels` (names, plurals,
  count forms), `Featured`, `Categories`, `CountryInfo` (normally `CountryPacks.StandardCountryInfo`), and the
  folders of its spec files (`Countries/<CC>/Specs`, ADR-0031) and translations (`Localisation`, shared for now).
  `CountryPacks` holds the country-independent helpers (catalog entry, level names, merged categories, the featured
  check `catalog.featured_missing`).
- `Countries/RO/`: `RomaniaPack`, `RomanianGeographyLoader` (SIRUTA, the 42-county check, malformed ids, ADR-0023),
  `SirutaRegister` (with `FormerUatIds`), `RomanianGeoAliases`, `RomaniaCatalogContent`, `CountyBoundaryBuilder` (HDX
  COD-AB) and `UatBoundaryBuilder` (ANCPI, its tile zooms and tolerances).
- `PipelineRunner` loads every pack's geography (one failing stops the build, as before), builds every pack's
  boundary levels, and writes one catalog entry per pack, in registration order. With one pack the step ids are
  unchanged (`geography`, `boundaries-<level>`); with several they are prefixed with the code (`ro-geography`).
- `GeographyReference` takes its aliases from the loader. The matcher's `BySiruta` and the reference's `UatForSiruta`
  are now `ByLocalCode` and `MunicipalityOf`: generic names for a national local code (stored in the contract's
  `codes.siruta`, named after the first country; renaming that field would need a `schemaVersion` bump).
- `ArtifactPublisher` takes the packs, for each country's level names in the credits' notes.
- Builders run against the first registered pack's geography; a builder for another country implements
  `ICountrySpecific`. The builders of Romanian sources (`Datasets/`, `Derived/`, `Overlays/`, `Sources/`) are part of
  the Romanian pack conceptually and stay where they are; they can move into `Countries/RO/` later.

## Consequences
+ A second country is a new `Countries/<CC>/` folder and one DI line; a test runs a fictional two-level country
  through the runner offline, without any Romanian code.
+ Published bytes are unchanged (checked: catalog, entities, boundaries, tiles and bounds identical).
− Still global, not per pack: `SourceRegistry` (every source in one list), the translation files, the category ids
  (`Domain.Catalog.Categories`) and `NameNormalizer`'s Romanian prefixes. Split them when a second country needs it.
− `codes.siruta` keeps its Romanian name in the contract.

## Amendment 2026-12-06 (modularity wave M2, phase 3; ADR-0059)
- Generic code names no country (`CountryNeutralityTests`: empty allow-list apart from the DI file and the module
  registry). What global sources took from Romania comes from the pack, read through `BuildContext.Country` and
  `OverlayContext.Country` (`StepContext.PackOf` picks the builder's pack: its `ICountrySpecific` code, else the first):
  `Adjective`, `LowestLevelPolygons` (`ILowestLevelPolygons`: the full-resolution lowest-level polygons, their URL and the
  source ids cited with them), `OsmExtractUrl`, `FirmsCountryName` and `Basemap` (`BasemapArea`, read by the `basemap`
  command). Shared services (`LowestLevelPlacing`, ex-`UatPlacing`; `OsmPoiSource`) pick the pack by the geography's code.
- Shared helpers left Romanian classes for Core: `SeriesBreak`, `SpecChecks.SumTolerance`, `SchoolYear.Of`,
  `LevelSums.Derive`, `LowestLevelLocator`; `GeoCodes.LocalCode()` reads `codes.siruta` until contract v4 (ADR-0063).
- Still Romanian in generic code: published texts that name Romanian publishers (INS, ANCPI) or neighbours, and the
  Wikidata layer's LMI property; ids such as `ro-population-grid-uat`. Published bytes unchanged (full forced build).

