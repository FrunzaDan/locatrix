# Sources/Osm: OpenStreetMap

Geofabrik's country PBF (ADR-0018), read once per build by `OsmPoiSource`; `OsmLayers` and `OsmFacilities` define the
layers (ADR-0036); `OsmCountBuilder` builds counts (kind `osm-count`).

## Sources

- `osm` - OpenStreetMap contributors; extract by Geofabrik GmbH - ODbL-1.0 (commercial use allowed, share-alike).
  ODbL artifacts set `Licence` on the draft; ratios inherit it.

## Builds

- `osm-count` specs (`ro-osm-*`), with `-per-10k` ratios in `Products/Ratios`; `ro-osm-*-points` overlays.
- `ro-osm-health-distance`: straight-line km from inhabited grid cells to the nearest hospital or pharmacy. Never
  call it travel time.

## Known source defects and rules

- Never publish contact or note tags; operators only if an organisation or recurring.
- A count of 0 gets the flag `unmapped` ("none mapped in OpenStreetMap", ADR-0027).
- Every `key=value` of a count spec must be named in the texts.
- Records behind a count (ADR-0083): `OsmCountItems.PersonLike` drops a name or operator that reads as a person's.
- Geofabrik's `romania-latest.osm.pbf` redirects to `http://`; see `Core/README.md`.
