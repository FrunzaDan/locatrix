# Mmap: protected areas

## What it is

The environment ministry's protected-area boundaries, as polygons and as the share of each UAT covered.

## Sources

- `mmap-protected-areas` - Ministerul Mediului, Apelor si Padurilor via data.gov.ro - CC-BY-4.0.

## Builds

Overlay `ro-protected-areas`, dataset `ro-protected-area-share`.

Both keep their slow part under `data/raw/_computed/<id>` (ADR-0071), keyed by the sites as read, not by the file:
`ProtectedAreaOverlap` the areas per UAT (also keyed by the UAT polygons and the geography), `ProtectedAreaCut` the
simplified sites and the tiles. Notes, titles and shared code do not recompute them; a change to a result needs a new
`AnalysisVersion` and a new pinned hash in `ProtectedAreaCacheTests`.

## Known source defects

None recorded yet.

## Adding to it

Another designation layer: read it through `ProtectedAreasSource`.
