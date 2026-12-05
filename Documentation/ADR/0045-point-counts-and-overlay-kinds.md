# ADR-0045: Point counts per place, overlays by year, line overlays

**Status:** Accepted as implemented (owner, 2026-12-04, "ok. proceed" after the wave 14 recommendations; wave 14 plan
wave 14 (`Documentation/Roadmap/history.md`)). Amends ADR-0013 (overlays) and ADR-0031 (spec files). Research 07 ADR 4.

## Context
- Several new sources are points with a date: NASA FIRMS fire detections (CC0, one CSV per year and country, VIIRS
  2012+, MODIS 2001–2026-11), USGS earthquakes (already an overlay, with `uat` since wave 13), Wikidata monuments
  (CC0, 9,910 with coordinates). Research 07 asks for counts per UAT per year from them.
- The OSM counts (`osm-count`, ADR-0036) count OSM elements per UAT from one PBF read; nothing counts the points of
  another source, and nothing counts per year.
- An overlay draws every feature at once. 25 years of fire detections (~10,000 a year) or a century of earthquakes
  is unreadable without a time filter, and the period select of the map does not reach overlays.
- Overlays are points or polygons (`OverlayGeometry`). ANAR rivers (160 MB SHP) and dikes are lines; rail lines
  later too.

## Options
1. **Counts as a spec kind over a published overlay** (`point-count`): the overlay is built once (with `uat`), and a
   spec counts its features per UAT and year, with declared filters. Overlay and dataset always agree.
2. A C# builder per counted source. Repeats the counting, the zero rule and the report for each source.
3. Counts computed in the browser from the overlay. Not cited as a dataset, no ranks, no place files.

For time: (a) **an optional `time` member on the overlay** (which date property, at which resolution) and a year
select in the layer panel; (b) one overlay per year (10–25 catalog entries per source). For lines: (a) **a `line`
geometry**, drawn and tiled like the others; (b) lines as thin polygons.

## Decision
Option 1, time (a), lines (a):
- **`point-count` spec kind** (`Countries/<CC>/Specs/<category>/<id>.json`): `overlay` (an overlay id of the same
  build), `dateProperty` (a `date` property; absent = one snapshot period named in the spec), indicators each with
  optional `filters` (property equals / is one of / at least / at most, declared in the spec, named in the indicator's
  description), `fromYear`/`toYear`, and the **zero rule** `zero`: `none-recorded` (the source covers the whole country
  in that year: a UAT without a point gets 0, "none recorded by <source>") or `coverage-gap` (as OSM: 0 with the
  `coverageGap` flag, never ranked). The dataset is a dependent of the overlay step (ADR-0034); its credits are the
  overlay's sources. County, region and country values are sums of the UATs (`DerivedLevels`). Points without `uat`
  (outside every UAT) are counted in the build report, never in a total. A count says what was recorded or detected,
  never what happened ("fire detections", not "fires").
- **Overlays by year:** `OverlayInfo.Time` = `{property, resolution: "year"}` (optional). The app shows one year at a
  time (the latest by default), with a year select and the player in the layer panel; URL `otime=<overlayId>:<year>`.
  Tiles carry the year as a property so the filter works on tiled layers. The legend names the year.
- **Line overlays:** `OverlayGeometry.Line` ("line": LineString / MultiLineString), drawn as lines (width by an
  optional numeric property, colour by category as today), tiled by `VectorTiler` like polygons, hover and click like
  points. Length per UAT, if wanted, is a later spec kind; not in this ADR.

## Consequences
- FIRMS, earthquakes and monuments counts are one JSON file each; per inhabitant or per km² go through ratio specs.
- The overlay and its counts always come from the same build; a filter change rebuilds the dataset only.
- Readers that ignore `time` still work (all features drawn); older catalogs have no `time`.
- `VectorTiler`, the map's overlay layers and the feature card gain a geometry; the style rules (`STATUS`, categories,
  hue) apply to lines unchanged.
- Risks: FIRMS's per-country CSV path is not a documented API (Research 07): the builder reports a missing year and
  keeps the previous version; detections include agricultural burning, so the notes say so.

## Implementation (wave 14, agents P and L; wave 14 (`Documentation/Roadmap/history.md`))
- `point-count` (`Derived/PointCountBuilder.cs`, `PointCountOverlayReader` reads the top-zoom tiles or the GeoJSON):
  the snapshot period field is `snapshotPeriod`; `coverage-gap` needs a `zeroLabel`; filters are checked at start-up
  against the overlay builder's `IDeclaredOverlayProperties`. Overlays now run before derived datasets; a count's
  fingerprint includes the overlay's version. Specs: `ro-fire-detections-uat`, `ro-earthquakes-uat`,
  `ro-wikidata-monuments-count` (snapshot, `coverage-gap`).
- Overlays by year: FIRMS (`time` on its `date` property); the GeoJSON holds the latest year only and the PMTiles every year,
  at zoom 5–6 (8.3 MB; zoom 4–8 was 20.7 MB). Earthquakes have no `time` yet. URL `otime=` only for non-latest years.
- Lines: ANAR rivers, lakes (polygons) and dams (points), rail stations as points; `VectorTiler` simplifies lines
  with plain Douglas–Peucker. Open: tiled layers open no card from a `feature=` link until clicked.
