# Modules: the map of Locatrix.BusinessLogic

## What it is

The backend is a modular monolith (ADR-0059). Everything about one provider, product or country is one folder with a
module class, its code, its `*.source.json` files and a `README.md` (what, sources and licence, ids built, known
source defects, how to add). Boundaries are checked by `Locatrix.Tests/Architecture` (country neutrality, file size,
module boundaries). Paths below are under `src/API/LocatrixApi/Locatrix.BusinessLogic/`.

## Key files / paths

| Group | Folder | One line |
|---|---|---|
| Engine | [Core](../src/API/LocatrixApi/Locatrix.BusinessLogic/Core/README.md) | abstractions, pipeline and steps, publishing, specs, formats, tiles; no provider, no country |
| Providers | [Sources](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/README.md) | providers any country can use |
| | [Sources/Ckan](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Ckan/README.md) | CKAN client and county-series helper |
| | [Sources/Eurostat](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Eurostat/README.md) | regional statistics (JSON-stat) |
| | [Sources/Gisco](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Gisco/README.md) | census 1 km grid, population per UAT |
| | [Sources/Gtfs](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Gtfs/README.md) | city transit feeds |
| | [Sources/NasaFirms](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/NasaFirms/README.md) | fire detections |
| | [Sources/Osm](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Osm/README.md) | OpenStreetMap counts, layers, distances |
| | [Sources/Tabular](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Tabular/README.md) | `table` and `points` spec kinds (ADR-0061) |
| | [Sources/Usgs](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Usgs/README.md) | earthquakes |
| | [Sources/Wikidata](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Wikidata/README.md) | monuments |
| Products | [Products](../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/README.md) | built from published artifacts |
| | [Products/Ratios](../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Ratios/README.md) | `ratio` specs |
| | [Products/PointCounts](../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/PointCounts/README.md) | `point-count` specs |
| | [Products/Places](../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Places/README.md) | one file per place |
| | [Products/Links](../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Links/README.md) | `links.json` |
| | [Products/SearchIndex](../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/SearchIndex/README.md) | `search/<CC>/features.json` (wave C) |
| | [Products/Twins](../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Twins/README.md) | `twins/<CC>/<level>.json` |
| | [Products/Checks](../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Checks/README.md) | `checks.json` |
| | [Products/Content](../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Content/README.md) | `content/<CC>.json`, examples (ADR-0063) |
| Romania | [Countries/RO](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/README.md) | the pack, specs, words |
| | [Countries/RO/Geography](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Geography/README.md) | SIRUTA, boundaries, UAT name matching |
| | [Countries/RO/Sources](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/README.md) | the 27 publishers below |
| | [Aep](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Aep/README.md) [Anar](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anar/README.md) [Ancpi](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ancpi/README.md) [Anm](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anm/README.md) [Anmcs](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anmcs/README.md) [Anofm](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anofm/README.md) [Anpm](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anpm/README.md) [Anpis](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anpis/README.md) [Apia](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Apia/README.md) | elections, hydrography, cadastre, weather, accreditation, unemployment, air, minimum income, farm land |
| | [Cnair](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cnair/README.md) [Cnas](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cnas/README.md) [Drpciv](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Drpciv/README.md) [Edu](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Edu/README.md) [Igsu](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/README.md) [Infofer](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Infofer/README.md) [Inp](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Inp/README.md) | main roads (noise maps), doctors, vehicles, schools and exams, floods, rail, heritage |
| | [Ins](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/README.md), [Census](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/Census/README.md), [Tempo](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/Tempo/README.md) | statistics office: census 2021, TEMPO, population |
| | [Mdlpa](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mdlpa/README.md), [LocalBudgets](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mdlpa/LocalBudgets/README.md) | programmes, chargers, local budgets |
| | [Mf](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mf/README.md) [Onrc](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Onrc/README.md) [Cestrin](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cestrin/README.md) [Situr](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Situr/README.md) | firms' statements and ANAF seats, trade register (ADR-0077), road programme, tourism registers (ADR-0076) |
| | [Mipe](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mipe/README.md) [Mmap](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mmap/README.md) [Ms](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ms/README.md) [Parliament](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Parliament/README.md) [Seap](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Seap/README.md) | EU projects, protected areas, hospitals, MPs, procurement |

## How it works

- Each module has a module class (`<Name>Module`, an `IPipelineModule`) that registers its builders, spec kinds and
  steps. `PipelineModules.All` lists every module, one sorted line each; the DI file keeps only core services and the
  loop over that list. There is no reflection scanning.
- A step's code hash (`StepCode.HashOf`) covers the shared code (`Core/`, the country packs and what they use), its own
  module folder and the modules it declares in `Uses`. Editing one module reruns its steps and those of its users.
  `ModuleBoundaryTests` fails if a module uses another one it does not declare.
- A source is described once, in a `*.source.json` next to the code that reads it (ADR-0060); `Core/Sources` loads and
  validates them. Defects live in the module README, not in ai_docs.
- Source defects index: [pipeline-sources](pipeline-sources.md).

## Gotchas / conventions

- A new file's namespace is its folder. Tests mirror the tree under `Locatrix.Tests/`.
- A module uses `Core/` and, for a country module, the pack's geography; other module uses are declared in `Uses`.
  `Core/` uses no module (wave 20; `ModuleBoundaryTests`' allow-lists empty): it defines seams the modules implement
  (`IDerivedDatasetBuilder`, `IOverlayCountBuilder`, `IPlaceFilesWriter`, `LinkControlRef`/`LinkFamily`,
  `IPipelineModule.CheckInputs`/`SpecSources`). Generic modules take words and registers from the pack
  (`StatisticsOffice`, `HeritageRegister`…, `CountryTexts`) and ids from `CountryIds.Of`; `Countries/<CC>/` builders
  are `ICountrySpecific` (`IRomaniaSpecific`); `CountryNeutralityTests` checks all of it.
- Add a module: (1) a folder with the code, its `*.source.json` and a `README.md` (at most 40 lines); (2) the module
  class; (3) one line in `PipelineModules.All`; (4) a line in this table; (5) the ids it builds in its README.
- A README holds the defects of its sources once. Never copy them into ai_docs.
