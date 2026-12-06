# Mmap: protected areas

## What it is

The environment ministry's protected-area boundaries. `ProtectedAreasSource` reads them once;
`ProtectedAreasOverlayBuilder` publishes the polygons and `ProtectedAreaShareBuilder` the share of each UAT covered.

## Sources

- `mmap-protected-areas` - Ministerul Mediului, Apelor si Padurilor via data.gov.ro - CC-BY-4.0.

## Builds

Overlay `ro-protected-areas` and dataset `ro-protected-area-share` (UAT, uses ANCPI polygons).

## Known source defects

None recorded yet. Add them here when the validation catches one.

## Adding to it

Another designation layer: read it through `ProtectedAreasSource` and add a builder here.
