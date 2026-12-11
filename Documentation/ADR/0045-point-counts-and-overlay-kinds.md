# ADR-0045: Point counts per place, overlays by year, line overlays

**Status:** Accepted as implemented (owner, 2026-12-04; wave 14). Amends ADR-0013 (overlays) and ADR-0031 (spec
files). Research 07 ADR 4.

## Context
- New point sources carry dates: NASA FIRMS fire detections (CC0, one CSV per year and country, VIIRS 2012+, MODIS
  2001–2026-11), USGS earthquakes, Wikidata monuments (CC0, 9,910 with coordinates). Research 07 asks for counts per
  UAT per year; only OSM elements were counted (`osm-count`, ADR-0036).
- An overlay drew every feature at once (25 years of ~10,000 fire detections is unreadable), and overlays were points
  or polygons only; ANAR rivers and dikes are lines.
- Rejected: a C# builder per counted source (repeats the zero rule and report); counting in the browser (no
  citation, ranks or place files); one overlay per year; lines as thin polygons.

## Decision
- **`point-count` spec kind** (`Countries/<CC>/Specs/<category>/<id>.json`, `Products/PointCounts`): `overlay` (an
  overlay of the same build), `dateProperty` (absent = one `snapshotPeriod`), indicators with optional declared
  `filters` (equals / one of / at least / at most; checked at start-up against the overlay's declared properties),
  `fromYear`/`toYear`, and the **zero rule**: `none-recorded` (a UAT with no point gets 0) or `coverage-gap` (0 with the
  `coverageGap` flag, never ranked; needs a `zeroLabel`). Higher levels are sums of UATs. Points outside every UAT are
  counted in the build report, never in a total. Names say what was recorded ("fire detections", not "fires").
  Overlays run before derived datasets; a count's fingerprint includes the overlay's version.
- **Overlays by year:** `OverlayInfo.Time` = `{property, resolution: "year"}`. The app shows one year at a time
  (latest by default) with a select and player; URL `otime=<overlayId>:<year>` for non-latest years; tiles carry the
  year so the filter works on tiled layers.
- **Line overlays:** `OverlayGeometry.Line` (LineString / MultiLineString), tiled by `VectorTiler` (Douglas–Peucker),
  hover and click like points.

## Consequences
- FIRMS, earthquake and monument counts are one JSON file each; the overlay and its counts come from one build.
- Readers that ignore `time` draw every feature.
- Risks: FIRMS's per-country CSV path is not a documented API (a missing year is reported, the previous version
  kept); detections include agricultural burning (said in the notes).
- As built (wave 14): FIRMS PMTiles hold every year at zoom 5–6 (8.3 MB; zoom 4–8 was 20.7 MB), its GeoJSON the latest
  year only. Earthquakes had no `time` then.
