# Sources/NasaFirms: fire detections

## What it is

NASA FIRMS active-fire detections: `FirmsDetections` reads the yearly CSVs (paths, filters); `FirmsOverlayBuilder`
publishes the points.

## Sources

- `nasa-firms` - NASA FIRMS, LANCE / ESDIS - CC0-1.0 (commercial use allowed).

## Builds

`ro-firms-fire-detections` (overlay) and `ro-fire-detections-uat` (`point-count` spec).

## Known source defects

- Yearly per-country CSVs (VIIRS 2012+, MODIS 2001+); the path is not a documented API. MODIS 2000 starts in November:
  skipped.
- Low-confidence detections and non-vegetation types are left out (counted).
- Detections, never "fires": agricultural burning is included.
- The NASA licence page answers 403 to tools; the quote is kept from Research 07.

## Adding to it

A new filter goes in `FirmsDetections`.
