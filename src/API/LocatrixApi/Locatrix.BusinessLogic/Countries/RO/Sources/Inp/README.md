# Inp: museums and places of worship

## What it is

The heritage institute's museum guide and list of places of worship, counted per UAT. `InpCounts` is the shared helper;
`InpMuseumsBuilder` and `InpWorshipBuilder` build the datasets.

## Sources

- `inp-museums`, `inp-worship` - INP via data.gov.ro - OGL-ROU-1.0 (commercial use allowed).

## Builds

`ro-inp-museums`, `ro-inp-worship-places`.

## Known source defects

- Museum guide: EDM XML without SIRUTA or coordinates; the UAT is found by name (the commune after "com.", else the
  locality before the county, within the county).
- Places of worship: a `|`-separated CSV with bare quotes (no quoting parser); record numbers repeat (361), so rows are
  counted.

## Adding to it

A new heritage list: a builder here that uses `InpCounts` and `UatNameMatcher` for the places.
