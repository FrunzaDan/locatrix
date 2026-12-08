# Pipeline sources (4): points, lines and registers

## What it is

Index of the defects of sources placed on the map or per UAT: Wikidata monuments, INP museums and worship, ANAR
hydrography, rail timetables, NASA FIRMS, the ANCPI cadastre, PNRR chargers, city GTFS, APIA land and RO-ADAPT. The text
lives in the module READMEs. Part 1: [pipeline-sources](pipeline-sources.md); counting overlay points: `point-count` in
[pipeline-specs](pipeline-specs.md).

## Key files / paths

| Topic | Where |
|---|---|
| RO-ADAPT climate projections | [Anm](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anm/README.md) |
| APIA land parcels (zips, `.dbf`, use codes) | [Apia](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Apia/README.md) |
| Wikidata monuments (P1770) | [Wikidata](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Wikidata/README.md) |
| INP museums, places of worship, RAN sites (EDM XML, few positions, CC BY-SA 4.0) | [Inp](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Inp/README.md) |
| Shapefiles, Stereo70, ANAR hydrography | [Anar](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anar/README.md) |
| Rail timetables, stations, day bits, positions | [Infofer](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Infofer/README.md) |
| NASA FIRMS | [NasaFirms](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/NasaFirms/README.md) |
| ANCPI cadastre | [Ancpi](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ancpi/README.md) |
| PNRR chargers | [Mdlpa](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Mdlpa/README.md) |
| UWWTD agglomerations (91/271) `points` spec | [Anar](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Anar/README.md) |
| Main roads of the noise maps (EPSG:3035 GPKG, length slips) | [Cnair](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cnair/README.md) |
| CESTRIN road programme (stages, opening-year text, lines drawn twice, length vs published) and roadside points (2020) | [Cestrin](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Cestrin/README.md) |
| City GTFS feeds | [Gtfs](../src/API/LocatrixApi/Locatrix.BusinessLogic/Sources/Gtfs/README.md) |
