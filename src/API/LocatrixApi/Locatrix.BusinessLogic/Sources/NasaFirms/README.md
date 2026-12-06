# Sources/NasaFirms: fire detections

## What it is

NASA FIRMS active-fire detections for one country: `FirmsDetections` reads the yearly CSVs,
`FirmsOverlayBuilder` publishes the points and the per-UAT count.

## Sources

- `nasa-firms` - NASA FIRMS, LANCE / ESDIS - CC0-1.0 (commercial use allowed).

## Builds

`<cc>-firms-fire-detections` (overlay, `ro-…`; ADR-0063) and `ro-fire-detections-uat` (spec of kind `point-count`, see `Products/PointCounts`).

## Known source defects

- Yearly per-country CSVs (VIIRS 2012+, MODIS 2001+). The path is not a documented API.
- 2000 MODIS starts in November: skipped.
- Low-confidence detections and non-vegetation types are left out (counted).
- They are detections, never "fires": agricultural burning is included.
- The NASA licence page answers 403 to tools; the quote is kept from Research 07.

## Adding to it

Read `FirmsDetections` first: it holds the file paths and filters; a new filter belongs there.
