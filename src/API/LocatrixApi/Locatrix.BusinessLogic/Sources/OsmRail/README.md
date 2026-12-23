# Sources/OsmRail: railways of OpenStreetMap

The tracks of a country's stored OpenStreetMap extract as a graph, and routes along them (ADR-0110). No artifact of its own:
a country's timetable module uses it (`Countries/RO/Sources/Infofer`). What is published from it is ODbL (ADR-0018).

## Files

- `OsmRailNetwork`: ways `railway=rail|narrow_gauge|light_rail` with their nodes, and named stations. Read once per extract
  (about 25 s), kept under `data/raw/_computed/<cc>-osm-rail` (ADR-0071). Code outside its `CodePaths` that changes what is
  found needs a new `AnalysisVersion`.
- `OsmRailSource`: loads it; `CostOf` says what a metre of siding or yard costs a route.
- `RailGraph`: edges between consecutive nodes. Tracks join only at shared nodes; a turn over 90° is no way (switches).
- `RailRouter`: shortest way through points in order; every track near a point is a candidate. Tries 500 m around a point,
  then 2,500 m. `Prefer` keeps later routes on the same one of two tracks.
- `RailLines`: routes as simplified lines that share their points. `Geodesy`: metres.

## Rules

- A separate module from `Sources/Osm`, so that a change here does not read the point layers' extract again.
- A route is the shortest, not a proof: the caller checks its length against a published one.
- `disused`, `abandoned`, `construction`, `proposed` tracks are left out; narrow gauge is read, not routed on.
