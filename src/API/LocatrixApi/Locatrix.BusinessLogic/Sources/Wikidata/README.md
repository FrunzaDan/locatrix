# Sources/Wikidata: monuments

## What it is

Historic monuments with coordinates from Wikidata's SPARQL service. `WikidataMonumentsOverlayBuilder` publishes them as
a point overlay and places each in a UAT.

## Sources

- `wikidata` - Wikimedia Foundation / Wikidata community - CC0-1.0 (commercial use allowed).

## Builds

`<cc>-wikidata-monuments` (overlay, `ro-…`; ADR-0063) and `ro-wikidata-monuments-count` (spec of kind `point-count`, see
`Products/PointCounts`).

## Known source defects

- The LMI property is **P1770** ("Romania LMI code"). P1587 is the Slovene register (Research 07 had it wrong).
- 30,247 items, 7,073 with coordinates: a subset, and the layer says so.
- The count per UAT is a `coverage-gap` zero ("none recorded on Wikidata"), not a real zero.

## Adding to it

Another register: a new property in `WikidataMonumentsOverlayBuilder` (today the LMI code P1770 only).
