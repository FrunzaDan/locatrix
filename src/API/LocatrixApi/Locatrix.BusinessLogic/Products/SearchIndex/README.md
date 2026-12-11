# Products/SearchIndex: the overlays' named features

`SearchIndexStep` (ADR-0075, `--only search-index`) reads every published point overlay and keeps each feature's id,
name, position (5 decimals) and `uat` in `search/<CC>/features.json` (catalog `countries[].searchIndex`), for God's
Eye search. Left out, each with an info issue: layers the pack names (`SearchIndexLeftOut`: names that may be
persons'), layers with under 1 distinct name per 100 features, names starting `Unnamed `. A tiled named layer warns;
over 1.5 MB gzipped warns. No source of its own: each layer's credits and licence (ODbL, CC BY-SA) carry over.

RO, 2026-12-07: 37,042 features of 11 layers, 834 KB gzipped; pharmacies, fuel and charging, hospitals left out by
the pack (owners' and doctors' names), FIRMS by the names rule.

## Known source defects

- OSM: 1,159 schools and 2,172 transport stops have no name (not indexed).

Adding: a layer to leave out goes in the pack's `SearchIndexLeftOut`, with why; a new rule in `SearchIndexReader`.
