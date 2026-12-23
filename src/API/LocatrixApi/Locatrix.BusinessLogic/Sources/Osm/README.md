# Sources/Osm: OpenStreetMap

Geofabrik's country PBF (ADR-0018), read once per extract by `OsmPoiSource`; `OsmLayers` and `OsmFacilities` define the
layers (ADR-0036); `OsmCountBuilder` builds counts (kind `osm-count`). Railway tracks: `Sources/OsmRail`.

## Sources

- `osm` - OpenStreetMap contributors; extract by Geofabrik GmbH - ODbL-1.0 (commercial use allowed, share-alike).
  ODbL artifacts set `Licence` on the draft; ratios inherit it.

## Builds

- `osm-count` specs (`ro-osm-*`), with `-per-10k` ratios in `Products/Ratios`; `ro-osm-*-points` overlays.
- `ro-osm-health-distance`: straight-line km from inhabited grid cells to the nearest hospital. Never
  call it travel time. Checked against the official count (`IFacilityRegister`, ADR-0102): a place whose mean could be
  over 1 km too long gets no value (`osm.distance_withheld`). Pharmacies are not measured: too many are unmapped.

## The stored extract

`OsmStoredExtract` keeps the elements found under `data/raw/_computed/<cc>-osm-extract` (ADR-0071). The key holds the
extract, every filter of every `osm-count` spec and all code of this folder, so a new or changed filter reads the extract
again. Each element's UAT is found on every build. Code outside this folder that changes what is found needs a new
`AnalysisVersion` and a new pinned hash in `OsmStoredExtractTests`.

## Known source defects and rules

- Never publish contact or note tags; operators only if an organisation or recurring.
- A count of 0 gets the flag `unmapped` ("none mapped in OpenStreetMap", ADR-0027).
- Every `key=value` of a count spec must be named in the texts.
- Records behind a count (ADR-0083): `OsmCountItems.PersonLike` drops a name or operator that reads as a person's.
- Geofabrik's `romania-latest.osm.pbf` redirects to `http://`; see `Core/README.md`.
