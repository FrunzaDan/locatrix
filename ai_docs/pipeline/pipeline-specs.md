# Pipeline: adding a dataset, ratio or overlay

Read when: you add a dataset, ratio or overlay.
Last verified: 2026-12-25, 1c49b69d

## What it is

How to add data, mostly as one JSON spec file (ADR-0031). Kinds and their members: [spec-kinds](spec-kinds.md).
Layers: [pipeline](pipeline.md).

## Decision tree (take the first that fits)

1. **A known kind** reads the source (TEMPO, Eurostat, ratio, OSM, point count, census, …): copy a neighbour in
   `Countries/<CC>/Specs/<category>/<id>.json`. No C#.
2. **A table** of places × values (CSV/XLSX/XLS/ODS, URL or CKAN): kind `table`; a point list (lat/lon CSV or
   GeoJSON): kind `points` (ADR-0061). No expressions, joins or computed columns.
3. **Several sources of one shape** no kind reads: a new kind (see spec-kinds).
4. **Logic** (odd layouts, per-row rules, totals to split): a bespoke builder in the publisher's module.

Always: steps 1, 4, 7–9 below. A bad spec file stops the build at start-up (exit 2, naming the file).

## Steps

1. Verify the source (URL, format, licence, commercial use, geo codes); cite it in
   `Documentation/Research/01-data-sources.md` and one `<id>.source.json` (ADR-0060) in the module folder
   (`Countries/<CC>/Sources/<P>/` or `Sources/<P>/`). `SourceFiles` checks it at start-up; `comments` hold reviewers'
   notes (never published); `logo` (`from`, `image` or `none`) points the `logos` step at the publisher (ADR-0085).
2. Builder: `IDatasetBuilder` → `DatasetDraft` (indicators with unit, `Aggregation.Sum`/`None`, decimals,
   `DerivedLevels`), observations, source URLs, `RetrievedAt`, notes. `IndicatorIds` lists every indicator up front.
3. Register it in the module class; list its ids in the README. Parsers `public static`, tested on real lines.
4. `build --only <id>`, read `build-report.json`, check values by hand against the source. The web app needs no change.
5. Ratios (ADR-0012): `plus` sums lines, `snapshotDenominator`, `excludePlaces`, `carriedFlags` (series breaks pass by
   themselves, `RatioFlags`; two flags join as `a+b`), `smallGroup` (people or firms below the line: always, ADR-0103); signed sums
   `{"sum": [{input}, {input, "sign": -1}]}` (2–4 terms); `allowNegative`; `fromYear`/`toYear`. A rate with a
   defensibly better side gets `direction` (ADR-0015); a total only `lower-is-better`, when it counts something bad
   (ADR-0097; `BadThingsAreNotGreenTests`). A ratio name must not contain ": ".
6. Overlays (ADR-0013): a `points` spec, else `IOverlayBuilder` with every property and the style declared. Ids `<cc>-…`
   (ADR-0063, `StepIdRules`); a rename adds the old id to the pack's `FormerIds`. Large layers: `OverlayDraft.Tiles` →
   PMTiles; too large for memory (IGSU, ADR-0017): `OverlayBuildOutput.Archive`. Lines (ADR-0045):
   `OverlayGeometry.Line`. By year: `OverlayDraft.Time`; a GeoJSON that holds one period only names it in
   `OverlayBuildOutput.FilePeriod` (checked at publish). Big files: `ReducedCache.GetOrCompute` (ADR-0049).
   Icon: `style.icon` / `categories[].icon`, a Material Symbols name the web app has (`npm run icons:add`), only when the
   web's `THING_ICONS` cannot tell from the id and category values (kinds named in Romanian); `OverlayIconTests`.
   Categories a cited standard ranks from bad to good: `Rating` (ADR-0140). Km or km² inside every UAT: `PlacePolygons.LoadAllAsync` / `SquareKmInside`,
   Anar's `LinesInPlaces`; an incomplete list gives no value, not 0 (ADR-0141, `PlaceSums`). Short text codes on a card need words in
   the web's `VALUE_WORDS` (`shared/map/overlay-format.ts`). A feature without a name of its own is named exactly like its
   category's label: the web then shows it in the site's language (`featureName`).
7. Romanian for every new text (ADR-0029): inline in the spec file, else `Core/Localisation/ro/*.json` (patterns for
   generated notes); otherwise `text.untranslated` and `CatalogLocaliserTests` fails.
8. Declared checks (ADR-0055): a `checks` block; never loosen a failing one.
9. Concepts (ADR-0057): a population or total-area indicator sets `concept` (`population.resident` /
   `population.domicile` / `area.km2`), one per concept per dataset. A cited target: `reference` (needs a direction).
   Modelled indicators: [indicator-kind](indicator-kind.md).
