# Modules: the map of Locatrix.BusinessLogic

Read when: you look for a source or product, its README, or the known defects of its data.
Last verified: 2026-12-26, 4f4495f5

## What it is

The backend is a modular monolith (ADR-0059). One provider, product or country = one folder with a module class, its
code, its `*.source.json` files (ADR-0060) and a `README.md`: what, sources and licence, ids built, known source
defects, how to add. Each source defect lives once, in the README of the module that parses the file; never copy one
into ai_docs. `Locatrix.Tests/Architecture` checks country neutrality, file size and module boundaries.

## Modules and where their defects live

| Module | Covers (README holds its sources' defects) |
|---|---|
| [Core](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Core/README.md) | engine: abstractions, pipeline and steps, publishing, specs, formats, tiles; download layer (timeouts, empty or short bodies, redirects, resumes, ADR-0049) |
| [Sources](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/README.md) | providers any country can use; rules shared by point overlays (placement, `geo.outside`) |
| [Ckan](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Ckan/README.md) [Eurostat](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Eurostat/README.md) [Gisco](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Gisco/README.md) [Gtfs](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Gtfs/README.md) [NasaFirms](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/NasaFirms/README.md) | CKAN client and county-series helper (licence per package, population ratio pairs); Eurostat flags and breaks; census grid, EU thresholds (ADR-0022); city transit feeds; fires |
| [Osm](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Osm/README.md) [OsmRail](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/OsmRail/README.md) [Tabular](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Tabular/README.md) [Usgs](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Usgs/README.md) [Wikidata](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Wikidata/README.md) | OSM counts, layers, `unmapped`, health distance; railway graph and routes along it (ADR-0110); `table`/`points` kinds (ADR-0061); earthquakes (`net = us`); monuments (P1770). `Sources/Emsc` is a source file only, no module |
| [Products](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/README.md) | built from published artifacts: [Ratios](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Ratios/README.md), [PointCounts](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/PointCounts/README.md), [Places](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Places/README.md), [GapsSeries](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/GapsSeries/README.md), [Links](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Links/README.md), [Relations](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Relations/README.md), [SearchIndex](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/SearchIndex/README.md), [Twins](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Twins/README.md), [Clusters](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Clusters/README.md), [Standouts](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Standouts/README.md), [Checks](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Checks/README.md), [Content](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Content/README.md), [Knowledge](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Knowledge/README.md), [Logos](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/Logos/README.md) (publishers' images: downloads their pages), [TimetableStops](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Products/TimetableStops/README.md) (places with a station or stop; phase `TimetableStops`) |
| [Countries/RO](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/README.md), [Geography](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Geography/README.md) | the pack, specs, words; SIRUTA, boundaries, UAT name matching (ADR-0046) |
| [Countries/RO/Sources](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/README.md) | the 28 publishers below |
| [Aep](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Aep/README.md) [Parliament](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Parliament/README.md) | elections, who voted for whom, councils' seats (ADR-0131), turnout, mayors' parties, continuity and majority; deputies and senators (firewall, form posts) |
| [Ins](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/README.md), [Tempo](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/Tempo/README.md), [Census](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/Census/README.md) | TEMPO matrices (justice, series breaks, pivot hangs, population), census 2021 |
| [Ancpi](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ancpi/README.md) [Anar](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anar/README.md) [Apia](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Apia/README.md) [Igsu](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/README.md) [Mmap](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mmap/README.md) | cadastre, `ro-uat-area`; hydrography, Stereo70, UWWTD; farm parcels; flood zones, FileGDB (ADR-0017); protected areas |
| [Anm](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anm/README.md) [Anpm](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anpm/README.md) [Anofm](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anofm/README.md) [Anpis](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anpis/README.md) | weather, RO-ADAPT, climate grids; air quality, large combustion plants, CO2 sites (places from the EU registry, ADR-0132); unemployment; minimum income (VMG files) |
| [Ms](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ms/README.md) [Cnas](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cnas/README.md) [Anmcs](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anmcs/README.md) [Drpciv](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Drpciv/README.md) [Edu](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Edu/README.md) | hospitals; doctors, providers; accreditation; vehicles; exams (withholding), schools, teachers |
| [Infofer](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Infofer/README.md) [Inp](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Inp/README.md) [Cnair](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cnair/README.md) [Cestrin](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cestrin/README.md) [Situr](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Situr/README.md) | rail timetables; museums, worship, RAN (CC BY-SA 4.0); main roads; road programme (ADR-0076); tourism registers |
| [Mdlpa](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mdlpa/README.md), [LocalBudgets](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mdlpa/LocalBudgets/README.md) [Mipe](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mipe/README.md) [Seap](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Seap/README.md) [Afir](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Afir/README.md) | public money (ADR-0046, `moneyBasis`; allocations and payments never added): programmes, chargers, industrial parks, local budgets; EU projects; procurement; rural development projects |
| [Onrc](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Onrc/README.md) [Mf](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mf/README.md) | trade register; financial statements and ANAF seats (ADR-0077, [business-registers](business-registers.md)) |
| [Mj](../../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mj/README.md) | register of associations and foundations; free-text seats (`Geography/SeatPlacer`) |

## How it works

- A module class (`<Name>Module`, `IPipelineModule`) registers its builders, spec kinds and steps;
  `PipelineModules.All` lists every module, one sorted line each. No reflection scanning.
- A step's code hash (`StepCode.HashOf`) covers shared code (`Core/`, the packs and what they use), its module and
  the modules in its `Uses`: editing a module reruns its steps and its users'. `ModuleBoundaryTests` fails on an
  undeclared use.

## Gotchas / conventions

- A file's namespace is its folder; tests mirror the tree under `Locatrix.Tests/`.
- `Core/` uses no module: it defines seams the modules implement (`IDerivedDatasetBuilder`, `IOverlayCountBuilder`,
  `IPlaceFilesWriter`, `LinkFamily`, …). Generic modules take words and registers from the pack (`CountryTexts`,
  `StatisticsOffice`…) and ids from `CountryIds.Of`; `Countries/<CC>/` builders are `ICountrySpecific`.
- Add a module: a folder with code, `*.source.json` and a README (≤ 40 lines, ids it builds, defects); the module
  class; one line in `PipelineModules.All`; a row in this table.
