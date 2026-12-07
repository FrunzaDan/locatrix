# Sources/Wikidata: monuments

## What it is

Historic monuments with coordinates from Wikidata's SPARQL service, for the register the pack names
(`ICountryPack.HeritageRegister`: Wikidata property, label language, code property and label, texts; Romania: LMI, P1770).
`WikidataMonumentsOverlayBuilder` publishes them as a point overlay and places each in a lowest-level place. A pack
without a register has no layer: the step is skipped (published with no features) with the info issue
`wikidata.no-register` (the builder throws `OverlaySkippedException`, which `OverlayStep` turns into that issue).

## Sources

- `wikidata` - Wikimedia Foundation / Wikidata community - CC0-1.0 (commercial use allowed).

## Builds

`<cc>-wikidata-monuments` (overlay, `ro-…`; ADR-0063) and `ro-wikidata-monuments-count` (spec of kind `point-count`, see
`Products/PointCounts`).

## Known source defects

- Romania: the LMI property is **P1770** ("Romania LMI code"). P1587 is the Slovene register (Research 07 had it wrong).
- `wikidata.source.json` is neutral ("Wikidata heritage-register codes"); Romania's LMI / P1770 wording is only in the pack's texts.
- 30,247 items, 7,073 with coordinates: a subset, and the layer says so.
- The count per UAT is a `coverage-gap` zero ("none recorded on Wikidata"), not a real zero.

## Adding to it

Another country's register: its pack's `HeritageRegister` (no code here). The query keeps the variable names
`labelRo`/`labelEn`, so Romania's request, and its raw cache, are unchanged.
