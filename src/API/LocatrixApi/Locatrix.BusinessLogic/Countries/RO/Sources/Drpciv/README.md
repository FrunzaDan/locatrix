# Drpciv: registered vehicles

## What it is

The vehicle registration directorate's yearly CSVs: make/model rows added up per county and year (`CountySeries`).

## Sources

- `drpciv-vehicles` - DRPCIV via data.gov.ro - OGL-ROU-1.0 (commercial use allowed).

## Builds

`ro-registered-vehicles`, `ro-passenger-cars-by-age`; ratios `ro-registered-vehicles-ratios`,
`ro-passenger-cars-age-shares`.

## Known source defects

- The 2012-2014 CSVs are dated from the resource description; the year must match the name.
- The age workbooks title some sheets with a county number or code ("40", "BH").
- Ratios come in pairs; see [Ckan](../../../../Sources/Ckan/README.md).

## Adding to it

A new year is found by `CountySeries`; check licence and national total in the report.
