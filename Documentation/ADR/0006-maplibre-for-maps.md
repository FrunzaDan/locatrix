# ADR-0006: MapLibre GL JS for maps

**Status:** Accepted (2026-12-02). Basemap line superseded by ADR-0019 (self-hosted).

## Context
Choropleths with fast re-styling, several layers, vector tiles at UAT level and below, heatmaps/clustering, time
animation.

## Decision
MapLibre GL JS 6 (WebGL, BSD-3), wrapped in a small Angular component. Basemap originally OpenFreeMap "positron"
(no key); the map stays usable without a basemap. OpenLayers (projections are handled in the pipeline) and Leaflet
(weak with large vectors) were rejected.

## Consequences
+ GPU rendering, data-driven styling, PMTiles (ADR-0016).
− Web Mercator display only (fine for Romania).
