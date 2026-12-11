# ADR-0018: OpenStreetMap data as a separate ODbL artifact

**Status:** Accepted (owner, 2026-12-02: POIs from OpenStreetMap via Geofabrik as separate ODbL artifacts; per-UAT
pharmacy ratio as its own ODbL dataset).

## Context
Pharmacies and transport stops exist in no official open dataset. OpenStreetMap has them under ODbL 1.0, which is
share-alike: a publicly used Derivative Database must be offered under ODbL (4.4), keep the licence (4.2) and be
offered whole in machine-readable form (4.6); a Produced Work only needs "© OpenStreetMap contributors" with a link.
The OSMF horizontal-layers guideline: filling gaps in a feature type with OSM makes the mix share-alike, so a feature
type comes from OSM or from an official source, never both. Our other datasets must not become share-alike.

## Decision
OSM artifacts kept apart: own overlays and datasets, each declaring ODbL; official datasets never read OSM-derived data.
- Input: Geofabrik `romania-latest.osm.pbf` (334,556,644 bytes, daily) read by our own PBF reader
  (`OsmPbfReader`; OsmSharp is stale, Geofabrik shapefiles lack the tags). No new package.
- Snapshot: the PBF header's replication timestamp is the period. Source `osm`: ODbL 1.0, "© OpenStreetMap
  contributors", openstreetmap.org/copyright.
- Contract: optional `licence` (`{id, name, url, commercialUse}`) on `DatasetInfo` and `OverlayInfo`, also written into
  the files; inherited by ratios (two different own licences cannot combine).
- Overlays `osm-pharmacies` and `osm-transport-stops` (one point per boarding place).
- Personal data: no contact, note or description tags; `operator` only when it names an organisation or recurs in 3+
  features. Points outside every UAT are left out and reported.
- Web: ODbL notice and licence in the map attribution while shown; every overlay offers its GeoJSON.
- Density `ro-osm-pharmacies` and `ro-osm-pharmacies-per-10k` (ODbL, no direction) over `ro-population-uat` (INS
  POP107D). Allowed: INS reuse terms ask only for a source quote (Law 109/2007, now 179/2022); CC BY 4.0 lets adapters
  license their adaptation differently with attribution kept (§3(b), §2(a)(5)(B)).

## Consequences
+ Street-level layers without touching other datasets' licences; the contract can state any artifact licence.
− OSM coverage is uneven (4,067 pharmacies in 752 of 3,181 UATs): a 0 means "none mapped" (ADR-0027).
− Exports combining ODbL data with others must carry ODbL (done for Explore GeoJSON and Analytics CSVs, ADR-0025).
