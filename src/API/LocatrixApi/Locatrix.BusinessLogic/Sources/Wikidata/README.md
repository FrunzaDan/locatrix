# Sources/Wikidata: monuments

## What it is

Historic monuments with coordinates from Wikidata's SPARQL service, for the register the pack names
(`ICountryPack.HeritageRegister`; Romania: LMI, P1770). `WikidataMonumentsOverlayBuilder` publishes and places them.
A pack without a register publishes no features, with the info issue `wikidata.no-register`.

## Sources

- `wikidata` - Wikimedia Foundation / Wikidata community - CC0-1.0 (commercial use allowed).

## Builds

`ro-wikidata-monuments` (overlay) and `ro-wikidata-monuments-count` (`point-count` spec).

## Known source defects

- Romania's LMI property is P1770. P1587 is the Slovene register (Research 07 had it wrong).
- 30,247 items, 7,073 with coordinates: a subset, and the layer says so.
- The count per UAT is a `coverage-gap` zero ("none recorded on Wikidata"), not a real zero.

## Adding to it

Another register: the pack's `HeritageRegister`. Keep the query variables `labelRo`/`labelEn` so Romania's raw cache
stays valid.
