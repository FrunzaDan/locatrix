# Pipeline: adding a dataset, ratio or overlay

## What it is

The steps to add a dataset, a ratio or an overlay to the pipeline, mostly as one JSON spec file (ADR-0031). Layers and files: [pipeline](pipeline.md).

## Add a dataset

`DatasetSpecLoader.EmbeddedFiles` reads only `Countries/<CC>/Specs/**`: other country content (`scenes.json`,
`checks.json`) is embedded next to the specs with its own loader.

0. **A known kind is one JSON file, no C# (ADR-0031):** a TEMPO "by [category,] county and locality" matrix
   (`tempo-locality`), an annual Eurostat NUTS table (`eurostat-regional`), ratios of published indicators (`ratio`) or
   OSM elements counted per UAT (`osm-count`: `match`/`except` tag conditions, `mergeNested`; ADR-0036):
   copy a neighbour in `Countries/<CC>/Specs/<category>/<dataset-id>.json` (format: `Specs/dataset-spec.schema.json`;
   every text `{"en": …, "ro": …}`; period rules `same-year`/`next-year`/`year-of-quarter`/`school-year-ending-in`/
   `school-year-population` + optional `fromYear`), then step 4. A bad file stops the build at start-up, naming it.
   Eurostat: `geoLevels` picks the NUTS codes asked for; an indicator may fix extra dimensions (`filters`, e.g.
   `{"sex": "F", "age": "Y65"}`; every indicator of the file names the same ones) and keep negative values
   (`allowNegative`); a dimension the response has with several codes and the spec does not fix stops the step.
1. Verify the source (URL, format, licence, commercial use, geo codes); record it in
   `Documentation/Research/01-data-sources.md` and `Sources/SourceRegistry.cs`.
2. Otherwise implement `IDatasetBuilder` in `Datasets/`: a `DatasetDraft` (indicators with unit, `Aggregation.Sum`/`None`,
   decimals, `DerivedLevels`), observations, source URLs, `RetrievedAt` (from the raw file), notes; `IndicatorIds` lists
   every indicator the draft can hold, known before the build (ratio inputs are checked against it at start-up, and a
   draft with an undeclared indicator fails the step; ADR-0031 wave 10 amendment).
3. Register it in `BusinessLogicDependencyInjection.cs`. Parsers `public static`, with xUnit tests on real
   sample lines (`Locatrix.Tests/<area>/`).
4. `build --only <id>`, read `build-report.json`, check values by hand. The frontend needs no change.
5. Ratio specs (ADR-0012): a sum of lines as input: `"plus": [...]` (lines the year lists, all required); one-period
   denominator: `"snapshotDenominator": true`; `excludePlaces`, `carriedFlags` (ADR-0027). An input no builder
   declares stops the CLI at start-up (exit 2, naming the spec file). A rate/ratio/share with a
   defensibly better side gets `"direction"` (ADR-0015); counts never (publisher checks).
   Signed sums (ADR-0012, wave 13): `numerator`/`denominator` may be `{"sum": [{"input": {…}}, {"input": {…}, "sign":
   -1}]}` (2–4 terms, any datasets, same period; the formula shows each, '−' for subtracted ones). A place lacking a
   term gets no value (`derived.missing-term`); a period only some terms have is reported once (`derived.term-no-period`);
   `allowNegative` keeps values below 0 (else `derived.negative`, left out); `toYear` with `fromYear` bounds the
   periods; ratio-level `notes` follow the formulas. Modelled indicators: [indicator-kind](indicator-kind.md).
6. Stations, events, areas: `IOverlayBuilder` in `Overlays/`, every property and the style declared (ADR-0013).
   Values a builder cannot publish honestly are left out and reported. Large layers: `OverlayDraft.Tiles` (zooms)
   → `overlays/<id>/tiles.pmtiles`; `OverlayFeature.DetailGeometry` feeds the tiles at full resolution; no measures.
   Too large for memory (IGSU floods, ADR-0017): the builder cuts its own tiles and returns `OverlayBuildOutput.Archive`
   (+ `FeatureCount`); ranked categories declare `severity` 1–3 (worse ramp + warning icon in the app).
7. Romanian for every new text (ADR-0029): in a spec file next to the English; for C# builders an entry in
   `Localisation/ro/*.json` (a pattern for generated notes), the publisher's own Romanian in `source.json`; `build`
   warns `text.untranslated` and `CatalogLocaliserTests` fails.
