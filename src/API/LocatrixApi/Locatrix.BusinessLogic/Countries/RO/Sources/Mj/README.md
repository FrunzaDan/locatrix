# Mj: associations and foundations

## What it is

The Ministry of Justice's national register of associations and foundations, reduced to counts per place.

## Sources

- `mj-ngo-register` - Ministry of Justice via data.gov.ro, package `registrul-national-ong-2026` - CC-BY-4.0 (commercial use allowed).

## Builds

`ro-associations-uat` (`AssociationsBuilder`, with `Geography/SeatPlacer`): open associations and foundations per UAT on the date of the newest file, new associations per
county and year since 2001; ratio `ro-associations-per-1000`.

## Known source defects

- The seat is free text with old encodings ("DESEºTI"), addresses and abbreviations. 96.4 % of the associations are on a UAT; most of the rest have a blank
  locality (Maramureș 727 lines). They count for the county and the country (`geo.unmatched`, by county, never the text: it can be a home address).
- One number can be on several lines, under an older and a newer name: 3,047 associations and 499 foundations counted once.
- A seat that moved to another county can keep the old court's county: a municipality's name elsewhere wins (373 associations).
- The name, address and purpose columns are never read (ADR-0131).

## Adding to it

A new year is a new package (`registrul-national-ong-<year>`): change `PackageName`. Unions, federations and trade unions are other files, not opened.
