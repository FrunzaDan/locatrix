# Pipeline sources (1): where source defects live

## What it is

Source defects the validation caught used to be written here. Since ADR-0059 each lives once, in the README of the module
that reads the source (what it is, sources and licences, ids built, known defects, how to add). This note is the index; the
module map is [modules](modules.md). More indexes: [ins](pipeline-sources-ins.md), [county](pipeline-sources-county.md),
[geo](pipeline-sources-geo.md), [civic](pipeline-sources-civic.md), [money](pipeline-sources-money.md).

## Key files / paths

| Topic | README that holds the defects |
|---|---|
| Download layer: timeouts, empty bodies, https redirects, resumed downloads (ADR-0049), short bodies (wave 24) | [Core](../src/API/LocatrixApi/Locatrix.BusinessLogic/Core/README.md) |
| Rules shared by point overlays (placement, `geo.outside`) | [Sources](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/README.md) |
| FileGDB reader (ADR-0017), flood zones | [Igsu](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/README.md) |
| Population grid, EU thresholds (ADR-0022) | [Gisco](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Gisco/README.md) |
| Eurostat flags and series breaks | [Eurostat](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Eurostat/README.md) |
| USGS earthquakes (`net = us` only) | [Usgs](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Usgs/README.md) |
| OpenStreetMap, `unmapped` flag, health distance (ADR-0018, 0027, 0036) | [Osm](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Osm/README.md) |
| Air quality (E1a, ozone, heavy metals) | [Anpm](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anpm/README.md) |
| Weather stations, RO-ADAPT climate | [Anm](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anm/README.md) |
| Unemployment (ANOFM) | [Anofm](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anofm/README.md) |
| Census 2021 tables, building age | [Ins/Census](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/Census/README.md) |
| ONRC trade register (seats by name, state precedence, repeated codes, cut downloads) | [Onrc](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Onrc/README.md) |
| MF financial statements and ANAF seats (layouts per year, garbage values, unplaced filers, CAEN Rev.3 in 2025) | [Mf](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mf/README.md) |
| SITUR tourism registers (localities by name, unplaced rows, ski areas) | [Situr](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Situr/README.md) |
| UAT name matching (ADR-0046) | [Geography](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Geography/README.md) |

## Gotchas / conventions

- Add a defect to the README of the module that reads the source; if it fits two, pick the module that parses the file.
- Keep each README at most 40 lines. A module with more defects than fit keeps them in a `DEFECTS.md` next to it
  (today: [Ins/Tempo](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/Tempo/DEFECTS.md)).
- Never copy a defect into an ai_docs note; link the README instead.
