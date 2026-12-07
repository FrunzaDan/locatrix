# Inp: museums, places of worship and archaeological sites

## What it is

The heritage institute's museum guide and list of places of worship, counted per UAT. `InpCounts` is the shared helper;
`InpMuseumsBuilder` and `InpWorshipBuilder` build the datasets; `RanSitesOverlayBuilder` the archaeological sites layer.

## Sources

- `inp-museums`, `inp-worship` - INP via data.gov.ro - OGL-ROU-1.0 (commercial use allowed).
- `inp-ran` - INP, National Archaeological Repertory, EDM XML 2025-10-14 via data.gov.ro - CC BY-SA 4.0 (the file's own
  `edm:rights`; the package says OGL-ROU-1.0). The overlay carries the licence (ADR-0018).

## Builds

`ro-inp-museums`, `ro-inp-worship-places`; overlay `ro-ran-archaeological-sites` (926 points, 465 KB, no tiles); `ro-ran-sites-uat` (all 27,502 RAN records per UAT by SIRUTA, `RanSitesPerUatBuilder`) and its ratio `ro-ran-sites-per-100km2` (spec in `Specs/heritage/`).

## Known source defects

- Museum guide: EDM XML without SIRUTA or coordinates; the UAT is found by name (the commune after "com.", else the
  locality before the county, within the county).
- Places of worship: a `|`-separated CSV with bare quotes (no quoting parser); record numbers repeat (361), so rows are
  counted.
- RAN XML: 27,502 sites (one `edm:ProvidedCHO` each, read as a stream), but only 949 with a position (the 2017 CSV had
  6,447 of 16,133); positions are text in degrees, minutes, seconds. 20 do not read (minutes or seconds of 60 or more,
  `45°43200"`), 3 lie outside the country (2 look like exchanged longitude and latitude), and 110 of the 926 placed fall
  in another county than the record's `județ`: reported in the build report, never corrected. No site is placed by its
  locality. Descriptions, creators and contributors are never read.

## Adding to it

A new heritage list: a builder here that uses `InpCounts` and `UatNameMatcher` for the places.
