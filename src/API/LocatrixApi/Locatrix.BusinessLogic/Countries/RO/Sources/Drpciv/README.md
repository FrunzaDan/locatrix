# Drpciv: registered vehicles

## What it is

The vehicle registration directorate's yearly CSVs per county. `RegisteredVehiclesBuilder` and
`PassengerCarsByAgeBuilder` add make/model rows up per county and year using `Sources/Ckan` `CountySeries`.

## Sources

- `drpciv-vehicles` - DRPCIV via data.gov.ro - OGL-ROU-1.0 (commercial use allowed).

## Builds

`ro-registered-vehicles`, `ro-passenger-cars-by-age`; their ratios `ro-registered-vehicles-ratios` and
`ro-passenger-cars-age-shares` are in `Products/Ratios`.

## Known source defects

- Each yearly CSV is about 22 MB; make/model rows are only added up.
- The 2012-2014 CSVs are dated from the resource description; the year must match the name.
- The age workbooks title some sheets with a county number or code ("40", "BH").
- Ratios come in pairs (per resident and per inhabitant by domicile); see [Sources/Ckan](../../../../Sources/Ckan/README.md).

## Adding to it

A new year: the package is found through `CountySeries`; check the licence and the national total in the report.
