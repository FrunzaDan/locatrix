# Products/Places: one file per place

`PlaceFilesBuilder` (Core's `IPlaceFilesWriter`, called by `PlacesStep`) writes `places/<CC>/<level>/<id>.json`
(ADR-0037): each dataset's series, every indicator's latest value with rank, percentile and population-band rank,
neighbours and credits (`PlaceCredits`). It reads published values and keeps files of unchanged places. No source of
its own. Format: `ai_docs/place-files.md`.

Adding a field: `Core/Pipeline/IPlaceFilesWriter.cs`, `PlaceFileJson.cs`, the `Locatrix.Domain` record and the schema;
run `Locatrix.Cli -- schema`.
