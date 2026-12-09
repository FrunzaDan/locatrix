# Core: the engine

## What it is

The part of the build that is the same for every provider and country (ADR-0059). It names no provider and, as a target,
no country (the ratchet is `Locatrix.Tests/Architecture/CountryNeutralityTests`). Modules in `Sources/`, `Products/` and
`Countries/<CC>/` plug into it; it never uses a module.

## Folders

| Folder | What |
|---|---|
| `Abstractions/` | `IRawStore`, `IArtifactStore`, `IComputeCache`, `IRemoteFiles` (implemented in `Locatrix.DataAccess`) |
| `Countries/` | `ICountryPack`: what a country gives the engine (with `LinkControlRef`, `LinkFamily`) |
| `Formats/` | CSV, ODS, XLS, XLSX, GeoPackage readers; `FileGdb/`, `Shapefile/` |
| `Geography/` | boundaries, `GeoMatcher`, `LowestLevelPlacing`, projections (`Laea3035`, `ObliqueStereographic`) |
| `Localisation/` | catalog texts and translations |
| `Overlays/` | `OverlayBuilder`, overlay tiling |
| `Pipeline/` | `PipelineRunner`, steps ([README](Pipeline/Steps/README.md)), `StepCode`, fingerprints, caches |
| | the seams products fill: `IDerivedDatasetBuilder`, `IOverlayCountBuilder`, `IPlaceFilesWriter` |
| `Publishing/` | writing datasets, overlays, the catalog, the changelog and the build report |
| `Sources/` | the source registry and the `*.source.json` loader and schema |
| `Specs/` | spec loader, `ISpecKind`, `SpecFileChecker`, the JSON schemas |
| `Text/`, `Tiles/` | name normalising and numbers; vector tiles and PMTiles |

## Known source defects (the download layer, in `Locatrix.DataAccess`)

- `RawStore`: an HTTP timeout, a body idle for 5 min or an empty HTTP 200 is `SourceUnavailableException` (that step
  fails, the build goes on; only a real Ctrl+C cancels the run). Empty bodies are never cached; a zero-byte cached file is
  fetched again. Large files: `RawFile.OpenRead()`, not `ReadAllBytes()`.
- Downloads are https only. .NET refuses https to http redirects; `Remote/HttpsUpgradeRedirectHandler` sits on both HTTP
  clients and asks for a same-host `http://` location over https instead. Any other redirect is returned as it is. The
  cache key stays the stable URL.
- `RawStore` resumes a broken GET from `<key>.bin.part` with `Range` + `If-Range` when the server answers 206, else
  restarts; up to `DownloadAttempts` (3) per call; the partial survives to the next run (ADR-0049). data.gov.ro sends
  `Accept-Ranges` but answers a Range with 200 and the whole file, so there it restarts.
- A body shorter than the announced length (`Content-Length`, or a resumed 206's `Content-Range` total) broke off: resumed
  or retried, never cached (data.gov.ro once ended a 699 MB ONRC file cleanly at 15 MB, wave 24). A cached file whose
  size differs from the `length` in its `.json` counts as missing. Without `Content-Length` (chunked) a cut can still
  pass: readers of large text files also require a final line break (Onrc, Mf).

## Adding to it

New engine code goes in the folder of its concern and must not use a module. A new step: implement `IPipelineStep`
(see the Steps README). A new module: [modules](../../../../../ai_docs/modules.md).
