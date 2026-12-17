# Products/SearchIndex: the overlays' named features

`SearchIndexStep` (ADR-0075, `--only search-index`) keeps each point-overlay feature's id, name, position and `uat` in
`search/<CC>/features.json`, for God's Eye search. Left out, each with an info issue: layers the pack names
(`SearchIndexLeftOut`: names that may be persons'), layers with few distinct names, names starting `Unnamed `. Each
layer's credits and licence (ODbL, CC BY-SA) carry over.

## Known source defects

- OSM: many schools and transport stops have no name (not indexed).
