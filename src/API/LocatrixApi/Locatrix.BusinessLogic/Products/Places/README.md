# Products/Places: one file per place

`PlaceFilesBuilder` (Core's `IPlaceFilesWriter`, called by `PlacesStep`) writes `places/<CC>/<level>/<id>.json`
(ADR-0037): each dataset's series, every indicator's latest value with ranks, neighbours and credits. The datasets'
credits entries go once into `contents.json` (`PlaceSharedFiles`). No source of its own. Format: `ai_docs/pipeline/place-files.md`.
