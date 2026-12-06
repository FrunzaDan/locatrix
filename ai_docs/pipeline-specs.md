# Pipeline: adding a dataset, ratio or overlay

## What it is

The steps to add a dataset, a ratio or an overlay to the pipeline, mostly as one JSON spec file (ADR-0031). Layers and files: [pipeline](pipeline.md).

## How to add data (decision tree)

Take the first that fits; a spec file is one JSON in `Countries/<CC>/Specs/<category>/<id>.json`, no C# (ADR-0031):
1. **A known kind** reads the source (TEMPO, Eurostat, ratio, OSM or point count, census, …): copy a neighbour.
2. **A table** whose rows are places and columns are values (CSV/XLSX/XLS/ODS, URL or CKAN): kind `table`; points with
   coordinates or GeoJSON: kind `points` (ADR-0061). No expressions, joins or computed columns.
3. **Several sources of one shape** no kind reads: a new kind (class + module `Kinds` line + schema entry).
4. **Logic** (odd layouts, per-row rules, totals to split): a bespoke builder in the publisher's module (steps below).
Kinds, members, limits: [spec-kinds](spec-kinds.md); a bad file stops the build at start-up. Always steps 1, 4, 7–9.

## Add a dataset (a builder)

`DatasetSpecLoader.EmbeddedFiles` reads only `Countries/<CC>/Specs/**` (`scenes.json`, `checks.json`: own loaders).

1. Verify the source (URL, format, licence, commercial use, geo codes); record it in
   `Documentation/Research/01-data-sources.md` and as one `<id>.source.json` (ADR-0060): a country's own publisher in
   `Countries/<CC>/Sources/<Provider>/`, a source usable for any country in `Sources/<Provider>/`. `SourceFiles` checks it
   at start-up (unique id, https urls, licence, known `commercialUse`, attribution), `Core/Sources/source.schema.json`
   documents it, `SourceRegistry.ById(id)` looks it up; a property there is only a name for callers. The file's
   `comments` array keeps the reviewers' notes (never published).
2. A builder: `IDatasetBuilder` in the publisher's module folder: a `DatasetDraft` (indicators with unit, `Aggregation.Sum`/`None`,
   decimals, `DerivedLevels`), observations, source URLs, `RetrievedAt` (from the raw file), notes; `IndicatorIds` lists
   every indicator the draft can hold, known before the build (ratio inputs are checked against it at start-up, and a
   draft with an undeclared indicator fails the step; ADR-0031 wave 10 amendment).
3. Register it in the module's class ([modules](modules.md); README lists its ids). Parsers `public static`, tested on real lines.
4. `build --only <id>`, read `build-report.json`, check values by hand. The frontend needs no change.
5. Ratio specs (ADR-0012): a sum of lines as input: `"plus": [...]` (lines the year lists, all required); one-period
   denominator: `"snapshotDenominator": true`; `excludePlaces`, `carriedFlags` (ADR-0027). An input no builder declares
   stops the CLI at start-up (exit 2, naming the spec file). A rate/ratio/share with a defensibly better side gets `"direction"` (ADR-0015); counts never (publisher checks).
   Signed sums (ADR-0012, wave 13): `numerator`/`denominator` may be `{"sum": [{"input": {…}}, {"input": {…}, "sign":
   -1}]}` (2–4 terms, any datasets, same period; the formula shows each, '−' for subtracted ones). A place lacking a
   term gets no value (`derived.missing-term`); a period only some terms have is reported once (`derived.term-no-period`);
   `allowNegative` keeps values below 0 (else `derived.negative`, left out); `toYear` with `fromYear` bounds the
   periods; ratio-level `notes` follow the formulas. Modelled indicators: [indicator-kind](indicator-kind.md).
   Large files (ADR-0049): `Core/Formats/Shapefile/DbfTable.OpenZip` (attributes only), `ReducedCache.GetOrCompute(cache, datasetId,
   ReducedCache.Key(codeHash, shas), reduce, issues)`. A ratio indicator's name must not contain ": " (its note
   "{name}: {formula}" is translated by a pattern that then fails to match).
6. Stations, events, areas: a plain point list (CSV lat/lon or GeoJSON) is a `points` spec file, no C# (ADR-0061,
   `Sources/Tabular/README.md`); otherwise `IOverlayBuilder` in the module folder (`Core/Overlays/` has the base and tiling), every property and the style declared (ADR-0013).
   Ids `<cc>-…` (ADR-0063, `StepIdRules`), never a dataset's; generic modules: `CountryIds.Of(packCode, LocalId)`; a rename
   adds the old id to the pack's `FormerIds`. Values a builder cannot publish honestly are left out and reported. Large
   layers: `OverlayDraft.Tiles` → `overlays/<id>/tiles.pmtiles`; `OverlayFeature.DetailGeometry` feeds the tiles at full resolution.
   Too large for memory (IGSU floods, ADR-0017): the builder cuts its own tiles and returns `OverlayBuildOutput.Archive`
   (+ `FeatureCount`); ranked categories declare `severity` 1–3 (worse ramp + warning icon in the app).
   Lines (ADR-0045): `OverlayGeometry.Line`; `VectorTiler` clips lines and simplifies them with plain Douglas–Peucker
   (the topology-preserving simplifier throws on repeated parts). By year: `OverlayDraft.Time` (a `date` property);
   a large point layer publishes the latest year in GeoJSON and every year in its PMTiles (counts read the top zoom).
   Helpers: `Countries/RO/Sources/Inp/InpCounts.cs` (every UAT, 0 flagged unlisted, sums), `Core/Formats/Shapefile/ShapefileReader`.
7. Romanian for every new text (ADR-0029): in a spec file next to the English; for C# builders an entry in
   `Core/Localisation/ro/*.json` (a pattern for generated notes), the publisher's own Romanian in `source.json`; else `build` warns `text.untranslated` and `CatalogLocaliserTests` fails.
8. Declared checks (ADR-0055): a `checks` block in the spec file ([spec-kinds](spec-kinds.md)); never loosen a failing one.
9. Concepts (ADR-0057): a population (persons, sum) or total area (km², sum) indicator sets `concept`
   (`population.resident` / `population.domicile` / `area.km2`), one per concept per dataset; a table that only repeats
   another dataset's count as its total sets none. Cited targets: `reference` (needs a direction).
