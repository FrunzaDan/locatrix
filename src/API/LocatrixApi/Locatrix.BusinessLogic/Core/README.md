# Core: the engine

The build code shared by every provider and country (ADR-0059). It names no provider and no target country
(`Locatrix.Tests/Architecture/CountryNeutralityTests`) and uses no module.

| Folder | What |
|---|---|
| `Abstractions/` | `IRawStore`, `IArtifactStore`, `IComputeCache`, `IRemoteFiles` (implemented in `Locatrix.DataAccess`) |
| `Countries/` | `ICountryPack` and the records a pack returns |
| `Formats/` | CSV, ODS, XLS, XLSX, GeoPackage, `FileGdb/`, `Shapefile/` |
| `Geography/` | boundaries, `GeoMatcher`, `LowestLevelPlacing`, projections |
| `Localisation/`, `Text/` | catalog texts and translations; name normalising, numbers |
| `Modules/` | `IPipelineModule`, `PipelineModules.All` ([README](Modules/README.md)) |
| `Overlays/`, `Tiles/` | `OverlayBuilder`, vector tiles, PMTiles |
| `Pipeline/` | runner, steps ([README](Pipeline/Steps/README.md)), `StepCode`, caches, product seams |
| `Publishing/` | datasets, overlays, catalog, changelog, build report |
| `Sources/`, `Specs/` | `*.source.json` loader and schema; spec loader, `ISpecKind`, JSON schemas |

## Known source defects (download layer, `Locatrix.DataAccess`)

- An HTTP timeout, a body idle for 5 min or an empty HTTP 200 is `SourceUnavailableException`: that step fails, the
  build goes on. Empty bodies are never cached. Read large files with `RawFile.OpenRead()`.
- Https only: `Remote/HttpsUpgradeRedirectHandler` turns a same-host https-to-http redirect into an https request.
- A broken GET resumes from `<key>.bin.part` when the server answers 206, else restarts; up to 3 attempts (ADR-0049).
  data.gov.ro sends `Accept-Ranges` but answers a Range with 200 and the whole file.
- A body shorter than its `Content-Length` is retried, never cached. Chunked bodies have no length, so readers of
  large text files also require a final line break (Onrc, Mf).
