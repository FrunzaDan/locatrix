# Sources/Osm: OpenStreetMap

## What it is

Reads Geofabrik's country PBF (ADR-0018) and builds counts, map layers and a distance dataset. `OsmPbfReader` and
`OsmPoiExtract` read it; `OsmPoiSource` (a singleton) reads it once per build and locates points in the UAT polygons
for every OSM artifact. `OsmLayers` and `OsmFacilities` define the layers (ADR-0036); `OsmCountBuilder` builds counts.

## Sources

- `osm` - OpenStreetMap contributors; extract by Geofabrik GmbH - ODbL-1.0 (commercial use allowed, share-alike).
  ODbL artifacts set `Licence` on the draft; ratios inherit it.

## Builds

- Counts: specs of kind `osm-count` (5): `ro-osm-fuel-charging`, `-health-facilities`, `-pharmacies`, `-schools`,
  `-supermarkets`; their `-per-10k` ratios are in `Products/Ratios`.
- Overlays: `<cc>-osm-fuel-charging-points`, `-hospitals-points`, `-pharmacies-points`, `-schools-points`, `-transport-stops-points` (`ro-…` for Romania; the pack's code, ADR-0063).
- `<cc>-osm-health-distance` (`ro-…`, from the pack's code): straight-line km from inhabited grid cells' centres (EPSG:3035, STR-tree) to the nearest
  hospital or pharmacy; residents of border cells shared by area. Never call it travel time.

## Known source defects and rules

- Never publish contact or note tags. Publish operators only if an organisation or recurring (`OsmLayers`).
- A count of 0 keeps its value but gets Locatrix's flag `unmapped` ("none mapped in OpenStreetMap", `coverageGap`,
  ADR-0027). A ratio carries a numerator flag only if its spec's `carriedFlags` names it (others are reported).
- Every `key=value` of a count spec must be named in the texts. `OsmPoiSource.Wanted` reads all spec filters in one
  pass; `OsmFacilities` layers reuse a spec's filter.
- Geofabrik's `romania-latest.osm.pbf` redirects to `http://...` (since 2026-12); see the download layer in
  `Core/README.md`. The cache key stays the stable URL.

## Adding to it

A new count: a spec file of kind `osm-count` with its filters; a new layer: an entry in `OsmLayers`.
