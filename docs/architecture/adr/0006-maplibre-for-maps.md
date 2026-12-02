# ADR-0006: MapLibre GL JS for maps

**Status:** Accepted (2026-12-02)

## Context
Need: choropleths with fast re-styling, multiple layers, future vector tiles (UAT level, ~3k polygons and
more), heatmaps/clustering for point data, time animation.

## Decision
MapLibre GL JS 6 (WebGL, open-source BSD-3), wrapped in a small standalone Angular component.
Basemap: OpenFreeMap "positron" (no key, attribution auto-added). The map remains usable without the basemap.
OpenLayers was rejected because its strength (arbitrary projections) is handled in the pipeline. Leaflet was
rejected for weak large-vector performance.

## Consequences
+ GPU rendering, data-driven styling, PMTiles path for Milestone 2.
− Web Mercator display only (fine for Romania).
− OpenFreeMap has no SLA. Production should self-host PMTiles basemap tiles (roadmap item).
