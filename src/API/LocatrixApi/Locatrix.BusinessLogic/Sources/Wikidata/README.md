# Sources/Wikidata: monuments

Historic monuments with coordinates from Wikidata's SPARQL service, for the register the pack names
(`ICountryPack.HeritageRegister`; Romania: LMI, P1770). A pack without a register publishes no features
(`wikidata.no-register`).

## Sources

- `wikidata` - Wikimedia Foundation / Wikidata community - CC0-1.0 (commercial use allowed).

## Builds

`ro-wikidata-monuments` (overlay) and `ro-wikidata-monuments-count` (`point-count` spec).

## Known source defects

- Romania's LMI property is P1770. P1587 is the Slovene register.
- Only a subset of items has coordinates, and the layer says so.
- The count per UAT is a `coverage-gap` zero ("none recorded on Wikidata"), not a real zero.
- Keep the query variables `labelRo`/`labelEn` so Romania's raw cache stays valid.
