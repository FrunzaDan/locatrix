# ADR-0018: OpenStreetMap data as separate ODbL artifacts

**Status:** Accepted (owner, 2026-12-02)

## Decision
- OSM-derived data (ODbL 1.0, share-alike) is kept apart: its own overlays and datasets, each declaring ODbL.
  Official datasets never read OSM-derived data. A feature type comes from OSM or from an official source, never both
  (OSMF horizontal-layers guideline), so no other dataset becomes share-alike.
- Contract: optional `licence` (`{id, name, url, commercialUse}`) on `DatasetInfo` and `OverlayInfo`, also written
  into the files; inherited by ratios (two different own licences cannot combine). An ODbL dataset may use a non-OSM
  denominator (e.g. INS population) when that source's terms allow it.
- Personal data: no contact, note or description tags; `operator` only when it names an organisation or recurs in 3+
  features.
- Web: ODbL notice and "© OpenStreetMap contributors" in the map attribution while shown; every overlay offers its
  GeoJSON; exports combining ODbL data with others carry ODbL.
- A 0 from OSM means "none mapped" (ADR-0027).
