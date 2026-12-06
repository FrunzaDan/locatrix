# Sources/Usgs: earthquakes

## What it is

USGS ComCat earthquakes inside the country's bounding box (taken from the build context). `EarthquakesOverlayBuilder` publishes the points and places
each in a UAT through `Core/Geography/LowestLevelPlacing`.

## Sources

- `usgs-comcat` - U.S. Geological Survey - us-public-domain (commercial use allowed).

## Builds

`<cc>-earthquakes` (overlay, `ro-…`; ADR-0063) and `ro-earthquakes-uat` (spec of kind `point-count`, see `Products/PointCounts`).

## Known source defects

- Only events with `net = us` are used: the other networks are CC BY-SA.
- A point outside every UAT is kept and counted in `geo.outside`.

## Adding to it

The magnitude floor is a constant in `EarthquakesOverlayBuilder`; the box comes from the country's boundaries.
