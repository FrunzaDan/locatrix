# Sources: providers any country can use

## What it is

One folder per data provider that is not tied to one country: a client or reader, parsers, builders, spec kinds and
the provider's `*.source.json` file (id, publisher, licence, attribution). A provider names no country; the country
comes from the spec file and the pack. Country publishers (INS, AEP, ...) live in `../Countries/<CC>/Sources/`.
Each folder has its own module class and README.

## Modules

| Folder | What | README |
|---|---|---|
| `Ckan/` | data.gov.ro style CKAN client and the county-series helper | [Ckan](Ckan/README.md) |
| `Eurostat/` | Eurostat regional statistics (JSON-stat) | [Eurostat](Eurostat/README.md) |
| `Gisco/` | GISCO census grid, population per UAT | [Gisco](Gisco/README.md) |
| `Gtfs/` | static GTFS feeds of city transit | [Gtfs](Gtfs/README.md) |
| `NasaFirms/` | NASA FIRMS fire detections | [NasaFirms](NasaFirms/README.md) |
| `Osm/` | OpenStreetMap counts, layers, distances | [Osm](Osm/README.md) |
| `Usgs/` | USGS earthquakes | [Usgs](Usgs/README.md) |
| `Wikidata/` | Wikidata monuments | [Wikidata](Wikidata/README.md) |

## Rules shared by providers

- A point overlay (USGS, ANPM, ANM, OSM, FIRMS) places each point in the lowest-level polygons through
  `Core/Geography/LowestLevelPlacing` (cached per build; its requests count in the fingerprint). A point outside every polygon
  is kept and counted in one info issue `geo.outside`. The source's own place text stays as `municipalityReported`.
- Every artifact names its sources by id; the licence of a source is read from its `*.source.json`, never written twice.

## Adding to it

1. New folder `Sources/<Provider>/` with the module class, the code and one `*.source.json` per licence.
2. Add the module on one line in `PipelineModules.All` and a README (at most 40 lines).
3. Map: [modules](../../../../../ai_docs/modules.md).
