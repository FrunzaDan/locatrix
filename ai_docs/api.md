# API (.NET data pipeline)

## What it is

The backend in `src/API/LocatrixApi/`: a console pipeline (no HTTP API until M2) that builds and publishes
every dataset, boundary level and overlay. Layered like the sibling repos (ADR-0014).

## Key files / paths

- `Locatrix.Domain/`: artifact contract records; keep in sync with `src/UI/src/app/interfaces/*`.
- `Locatrix.BusinessLogic/`: `Abstractions/` (`IRawStore`, `IArtifactStore`), `Sources/` (CKAN, Eurostat
  JSON-stat, INS TEMPO, `SourceRegistry`), `Text/` (CSV, XLSX, Romanian numbers, names), `Geography/`,
  `Datasets/`, `Derived/`, `Overlays/` (+ `GeoPackageReader`, `OverlayTiling`), `Tiles/` (ADR-0016: `TileMath`,
  `MvtEncoder`, `VectorTiler`, `PmTilesWriter`; no NuGet), `Pipeline/PipelineRunner` (steps isolated),
  `Publishing/ArtifactPublisher` (versions, stale, style checks), `BusinessLogicDependencyInjection.cs`.
- `Locatrix.DataAccess/`: `Raw/RawStore`, `Artifacts/ArtifactFileStore`, `Configuration/*Options`.
- `Locatrix.Cli/Program.cs`: arguments, `AddBusinessLogic()` + `AddDataAccess()`, runs the pipeline.
- Layer rule (tested in `Locatrix.Tests/Architecture`): Domain ← BusinessLogic ← DataAccess ← Cli.

## Add a dataset

1. Verify the source (URL, format, licence, commercial use, geo codes); record it in
   `Documentation/Research/01-data-sources.md` and `Sources/SourceRegistry.cs`.
2. Implement `IDatasetBuilder` in `Datasets/`: a `DatasetDraft` (indicators with unit, `Aggregation.Sum`/`None`,
   decimals, `DerivedLevels`), observations, source URLs, `RetrievedAt` (from the raw file), notes.
3. Register it in `BusinessLogicDependencyInjection.cs`. Parsers `public static`, with xUnit tests on real
   sample lines (`Locatrix.Tests/<area>/`).
4. `build --only <id>`, read `build-report.json`, check values by hand. The frontend needs no change.
5. A ratio of two published indicators: a `RatioDefinition` in `Derived/DerivedDatasets.cs` (ADR-0012).
   A rate/ratio/share with a defensibly better side gets `Direction:` (ADR-0015); counts never (publisher checks).
6. Stations, events, areas: `IOverlayBuilder` in `Overlays/`, every property and the style declared (ADR-0013).
   Values a builder cannot publish honestly are left out and reported. Large layers: `OverlayDraft.Tiles` (zooms)
   → `overlays/<id>/tiles.pmtiles`; `OverlayFeature.DetailGeometry` feeds the tiles at full resolution; no measures.

## Geography (ADR-0003)

- `GeoMatcher`: exact code → normalised name → alias → `?` wildcard → unmatched (reported, never dropped).
- NFD normalisation handles ş/ș, ţ/ț. SIRUTA via CKAN; fails unless 42 counties. Locality → UAT:
  `GeographyReference.UatForSiruta`. Boundaries: one step per level; a failed level keeps its file. Simplify
  a level with `CoverageSimplifier`; repair source polygons with `GeometryFixer` first and report it.

## Gotchas (source defects the validation caught; keep it)

- USGS: only `net = us` events (others are CC BY-SA). ANPM D names people: station facts only. ANM: 20 stations lack a location.
- ANPM E1a: validity 1/2/3; means only with 90 % capture; bad or repeated values reported, never averaged.
  Ozone (`OzoneOf`): Annex VII 8-hour means and summer-month rule, not the 90 % rule; times as written (+02:00).
  CO is in mg.m-3 (`UnitOf`); SO2/CO/benzene use the 90 % rule; `Daily8HourMaxima` serves ozone and CO.
- ANOFM: two CSV layouts, odd county names, May 2019 wrong file, 2019-02..11 national rate repeated
  (`RejectRepeatedCountyRates`), county sum vs national total (1 %). TEMPO: shape checked; county sums only when complete.
- TEMPO "category, county, locality" matrices: `TempoLocalityBuilder` (a spec per dataset; INS's TOTAL rows for
  county/country). The pivot omits zeros: 0 only for listed localities, and only when the county total matches.
