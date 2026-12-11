# Sources/Osm: OpenStreetMap

## What it is

Geofabrik's country PBF (ADR-0018). `OsmPoiSource` reads it once per build (`OsmPbfReader`, `OsmPoiExtract`) and
places points in the UAT polygons; `OsmLayers` and `OsmFacilities` define the layers (ADR-0036); `OsmCountBuilder`
builds counts.

## Sources

- `osm` - OpenStreetMap contributors; extract by Geofabrik GmbH - ODbL-1.0 (commercial use allowed, share-alike).
  ODbL artifacts set `Licence` on the draft; ratios inherit it.

## Builds

- `osm-count` specs (5): `ro-osm-fuel-charging`, `-health-facilities`, `-pharmacies`, `-schools`, `-supermarkets`;
  `-per-10k` ratios in `Products/Ratios`.
- Overlays `ro-osm-fuel-charging-points`, `-hospitals-points`, `-pharmacies-points`, `-schools-points`,
  `-transport-stops-points`.
- `ro-osm-health-distance`: straight-line km from inhabited grid cells to the nearest hospital or pharmacy. Never
  call it travel time.

## Known source defects and rules

- Never publish contact or note tags; operators only if an organisation or recurring.
- A count of 0 gets the flag `unmapped` ("none mapped in OpenStreetMap", ADR-0027). A ratio carries it only if its
  spec's `carriedFlags` names it.
- Every `key=value` of a count spec must be named in the texts.
- Geofabrik's `romania-latest.osm.pbf` redirects to `http://` (since 2026-12); see `Core/README.md`.

## Adding to it

A new count: a spec of kind `osm-count`; a new layer: an entry in `OsmLayers`.
