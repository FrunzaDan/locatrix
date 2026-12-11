# Apia: agricultural land (LPIS)

## What it is

The farm-payment agency's land parcel registry: hectares per SIRUTA and use code from the yearly zips' `.dbf`.

## Sources

- `apia` - APIA via data.gov.ro - CC-BY-4.0 (commercial use allowed).

## Builds

`ro-apia-declared-parcels`, `ro-apia-reference-blocks`; ratio `ro-apia-agricultural-share`.

## Known source defects

- Zips of 1.0-1.6 GB each; sums cached in `data/raw/_computed/<dataset-id>/`.
- Undocumented use codes (PA, TAn/PPn/CPn, TAi/PPi/CPi) go to "other use codes", listed in the report.

## Adding to it

A new year: one `ApiaPackage(year, name)` line in the builder's `Packages` list.
