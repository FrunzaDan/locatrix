# Inp: museums, places of worship and archaeological sites

## What it is

The heritage institute's museum guide and places of worship counted per UAT, and the National Archaeological
Repertory (RAN) as a layer and a count.

## Sources

- `inp-museums`, `inp-worship` - INP via data.gov.ro - OGL-ROU-1.0 (commercial use allowed).
- `inp-ran` - INP, RAN, EDM XML 2025-10-14 via data.gov.ro - CC BY-SA 4.0 (the file's `edm:rights`; the package says
  OGL-ROU-1.0). The overlay carries the licence (ADR-0018).

## Builds

`ro-inp-museums`, `ro-inp-worship-places`; overlay `ro-ran-archaeological-sites` (no tiles);
`ro-ran-sites-uat` (all records by SIRUTA) and ratio `ro-ran-sites-per-100km2`.

## Lists behind the counts (ADR-0083)

`ro-inp-worship-places` lists places (name, type, cult, locality, street address, dating; `Ref` = record
number); `ro-ran-sites-uat` lists sites (name, type, period, locality, link to the RAN record; `Ref` = RAN
code). Parish, clergy, legal regime, descriptions, discoverers and contributors are never read.

## Known source defects

- Museum guide: no SIRUTA or coordinates; the UAT is found by name through `UatNameMatcher.Resolve` (reported).
- Places of worship: `|`-separated CSV with bare quotes; record numbers repeat (361), so rows are counted.
- RAN: 27,502 sites, only 949 with a position, as degrees-minutes-seconds text.
  20 do not read (minutes or seconds of 60 or more), 3 lie outside the country (2 look like swapped coordinates), 110
  of the 926 placed fall in another county than their `județ`: reported, never corrected. No site is placed by
  locality.

## Adding to it

A new heritage list: a builder using `InpCounts` and `UatNameMatcher`.
