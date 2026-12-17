# ADR-0013: Map overlays (stations, events and areas) as a second artifact type

**Status:** Accepted (2026-12-02)

## Decision
- `catalog.overlays[]` lists `OverlayInfo`: geometry, declared `properties`, `style`, period, status, version,
  provenance. Features live in `overlays/<id>/features.geojson` with `id`, `name` and only declared properties. The
  app draws them without knowing the country, source or attribute names.
- A failed overlay keeps its previous file, marked stale. Values Locatrix computes say so; values that cannot be
  published honestly are left out and reported. Shares derived from overlay sources are ordinary datasets with a
  `formula`.
- A numeric property may declare `bands` (`{upTo, rating, label}`) only from a cited reference (e.g. air quality
  against EU directive limits); worse bands are also drawn larger.
- Every point overlay carries `uat` and `municipality`; points outside the country are counted in the build report.
