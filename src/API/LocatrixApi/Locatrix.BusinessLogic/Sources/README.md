# Sources: providers any country can use

One folder per provider not tied to one country, each with a module class, its `*.source.json` and a README. The
country comes from the spec file and the pack. Country publishers live in `../Countries/<CC>/Sources/`.

- [Ckan](Ckan/README.md): CKAN client, county-series helper
- [Eurostat](Eurostat/README.md): regional statistics (JSON-stat)
- [Gisco](Gisco/README.md): census 1 km grid, population per UAT
- [Gtfs](Gtfs/README.md): city transit feeds
- [NasaFirms](NasaFirms/README.md): fire detections
- [Osm](Osm/README.md): OpenStreetMap counts, layers, distances
- [Tabular](Tabular/README.md): `table` and `points` spec kinds
- [Usgs](Usgs/README.md): earthquakes
- [Wikidata](Wikidata/README.md): monuments
- `Emsc/`: only `emsc-seismicportal.source.json`, the live earthquake layer's source (ADR-0050); no module

Shared rules:

- A point overlay places each point in the lowest-level polygons through `Core/Geography/LowestLevelPlacing`. A point
  outside every polygon is kept and counted in one info issue `geo.outside`; the source's place text stays as
  `municipalityReported`.
- An artifact names its sources by id; the licence is read from the `*.source.json`, never written twice.

Adding: see [modules](../../../../../ai_docs/modules.md).
