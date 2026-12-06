# Apia: agricultural land (LPIS)

## What it is

The farm-payment agency's land parcel registry. `ApiaLandReader` reads the yearly zips (only the `.dbf`, through
`Core/Formats/Shapefile/DbfTable`) and sums hectares per SIRUTA and use code; `ApiaLandBuilder` publishes them.

## Sources

- `apia` - APIA via data.gov.ro - CC-BY-4.0 (commercial use allowed).

## Builds

`ro-apia-declared-parcels`, `ro-apia-reference-blocks`; the ratio `ro-apia-agricultural-share` is in `Products/Ratios`.

## Known source defects

- The zips are 1.0-1.6 GB each. The sums are cached by `Core/Pipeline/ReducedCache` in
  `data/raw/_computed/<dataset-id>/`.
- Undocumented use codes (PA, TAn/PPn/CPn, TAi/PPi/CPi) go to "other use codes", listed in the report.
- The yearly packages are a fixed list in `ApiaLandBuilder`.

## Adding to it

A new year: one `ApiaPackage(year, name)` line in the `Packages` list of `ApiaLandBuilder`.
