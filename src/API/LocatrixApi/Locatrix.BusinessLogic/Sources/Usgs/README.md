# Sources/Usgs: earthquakes

## What it is

USGS ComCat earthquakes inside the country's bounding box; `EarthquakesOverlayBuilder` publishes and places them.

## Sources

- `usgs-comcat` - U.S. Geological Survey - us-public-domain (commercial use allowed).

## Builds

`ro-earthquakes` (overlay) and `ro-earthquakes-uat` (`point-count` spec).

## Known source defects

- Only events with `net = us` are used: the other networks are CC BY-SA.

## Adding to it

The magnitude floor is a constant in `EarthquakesOverlayBuilder`.
