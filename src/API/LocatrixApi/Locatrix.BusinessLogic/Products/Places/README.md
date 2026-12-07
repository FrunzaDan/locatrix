# Products/Places: one file per place

## What it is

`PlaceFilesBuilder` (Core's `IPlaceFilesWriter`, registered by the module) writes `places/<CC>/<level>/<id>.json` for
every place (ADR-0037): each dataset's series for the place, every indicator's latest value with its rank, percentile
and population-band rank, the neighbours, and the credits. It reads published values (`PublishedValues`,
`PlaceBandReader`, `PlaceNeighbourReader`) and keeps the previous files for unchanged places (`PreviousPlaceFiles`). The
format is in `ai_docs/place-files.md`.

## Sources

None of its own. `PlaceCredits` collects the credits of the datasets and overlays a place uses.

## Builds

Core's places step (`PlacesStep`, one per pack) calls the writer; its output is the place files and their entry in the
build report.

## Known source defects

None of its own.

## Adding to it

A new field in the place file: `Core/Pipeline/IPlaceFilesWriter.cs` (input and result) and `PlaceFileJson.cs`, with the
`Locatrix.Domain` record and the schema; run `Locatrix.Cli -- schema`.
