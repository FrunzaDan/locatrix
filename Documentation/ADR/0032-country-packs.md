# ADR-0032: Country packs: each country's geography, boundaries and catalog content behind one interface

**Status:** Accepted (2026-12-04)

## Context
Romania was hard-coded in the generic pipeline (runner, geography loader, aliases, publisher, catalog content). A
second country would have meant editing generic code. Configuration alone cannot hold a country's register parser or
boundary code; a country switch in the runner was rejected.

## Decision
- `ICountryPack` per country, registered in DI: code and name, `LoadGeographyAsync` (register → `GeographyReference`
  with the country's checks and aliases), `Boundaries` (one `IBoundarySource` per level), `Levels`, `Featured`,
  `Categories`, `CountryInfo`, and the folders of its specs and translations. Shared helpers in `CountryPacks`.
- `Countries/RO/`: `RomaniaPack`, SIRUTA loader and register, aliases, catalog content, county and UAT boundaries.
- The runner loops over the packs and writes one catalog entry per pack; with one pack step ids are unchanged.
- Generic names for national codes (`ByLocalCode`, `MunicipalityOf`); the contract field stays `codes.siruta` until
  contract v4 (ADR-0063).

## Consequences
+ A second country is a `Countries/<CC>/` folder and one DI line; a test runs a fictional country offline.
+ Published bytes unchanged.

## Amendments
- **2026-12-06, M2 phase 3 (ADR-0059).** Generic code names no country (`CountryNeutralityTests`). Country facts come
  from the pack via `BuildContext.Country` / `OverlayContext.Country`: `Adjective`, `LowestLevelPolygons`,
  `OsmExtractUrl`, `FirmsCountryName`, `Basemap`. Shared helpers moved to Core. Published bytes unchanged.
