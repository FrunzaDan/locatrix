# Products/SearchIndex: the overlays' named features

## What it is

`SearchIndexStep` (ADR-0075, wave C): every published point overlay of a country read from its GeoJSON
(`SearchIndexReader`), each feature with an id, a name and a Point kept as id, name, position (5 decimals) and its
`uat` property as `place`, written to `search/<CC>/features.json` and named by the catalog's `countries[].searchIndex`.
God's Eye's search lists them after the places. Left out, each with an info issue: a layer the pack names
(`ICountryPack.SearchIndexLeftOut`: names that may be persons' names), a layer with fewer than 1 different name per
100 features (generated labels), names starting with `Unnamed ` (the OSM builders' placeholder). A tiled point layer
with names is a warning (its GeoJSON may be an overview). Above 1.5 MB gzipped: a warning to split per overlay.

## Sources

None of its own. It reads published overlay files; its credits are theirs, each layer's own licence (ODbL, CC BY-SA)
on its credits entry.

## Builds

The report step `search-index` (`--only search-index`, or `--only <overlay>`) and `search/<CC>/features.json`.
RO, 2026-12-07: 37,042 features of 11 layers, 3.87 MB, 834 KB gzipped; pharmacies, fuel and charging stations and
hospitals left out by the pack (owners' and doctors' names), FIRMS by the names rule.

## Known source defects

- OSM: 1,159 schools and 2,172 transport stops have no name (placeholder, not indexed).

## Adding to it

A layer to leave out: the pack's `SearchIndexLeftOut`, with why. A new rule: `SearchIndexReader`, with a unit test.
