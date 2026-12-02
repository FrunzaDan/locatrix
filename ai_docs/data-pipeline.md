# Data pipeline

## Add a dataset
1. Verify the source first: URL, format, licence, commercial use, geography codes. Record it in
   docs/research/01-data-sources.md and add the source to `Sources/SourceRegistry.cs`.
2. Implement `IDatasetBuilder` in `Locatrix.Ingestion/Datasets/`. Return a `DatasetDraft` with indicators
   (unit, `Aggregation.Sum` or `None`, decimals, `DerivedLevels` for values Locatrix computes), observations,
   source URLs, `RetrievedAt` (from the raw file), and notes.
3. Register it in `Locatrix.Cli/Program.cs`. Make parsers `public static` and add xUnit tests with real
   sample lines (`tests/Locatrix.Ingestion.Tests`).
4. Run `build --only <id>`, read `build-report.json`, check values by hand. The frontend needs no change.
5. A ratio of two published indicators (per 1,000 inhabitants…) is not a source builder: add a
   `RatioDefinition` to `Derived/DerivedDatasets.cs` with a period rule and a `formula` (ADR-0012).
6. Points or polygons that are not values of a place (stations, events, areas): implement `IOverlayBuilder`
   (`Overlays/`), declare every property and the style; register it in Program.cs (ADR-0013). Values a
   builder cannot publish honestly (incomplete year, other licence) are left null/out and reported.

## Geography (ADR-0003)
- IDs: country `RO`, county = NUTS 3 code (`RO121`), UAT = `RO_<SIRUTA>`.
- `GeoMatcher` order: exact code → normalised name → alias (`RomanianGeoAliases`) → `?` wildcard → unmatched.
  Unmatched names are reported, never dropped silently.
- Names: NFD normalisation handles ş/ș and ţ/ț. SIRUTA edition via CKAN; fails unless there are 42 counties.
- A locality SIRUTA code (a school's village, a Bucharest sector) → its UAT: `GeographyReference.UatForSiruta`.
- Boundaries: one step per level (`boundaries-nuts3`, `boundaries-lau`); a failed level keeps its previous file.
  Simplify a whole level with `CoverageSimplifier` so neighbours keep shared borders; repair invalid source
  polygons with `GeometryFixer` first (it crashes otherwise) and report the repairs.

## Validation that caught real source defects (keep it)
- USGS ComCat mixes in ISC-GEM origins (CC BY-SA 3.0): only `net = us` events are published.
- ANPM dataflow D names contact persons: read station facts only. ANM: 20 bulk stations have no location.
- ANPM E1a (150 MB, streamed): validity 1/2/3 = valid; means only with 90 % capture (Directive Annex XI);
  negative, repeated or unreadable values and unknown codes are reported, never averaged in.
- ANOFM: two CSV layouts (`;` with RO numbers, `,` with EN numbers); `CARA?-SEVERIN`, `MUN. BUC.`, `SATU M.`;
  May 2019 has the wrong file; 2019-02..11 repeat the national rate on every county row
  (`RejectRepeatedCountyRates`); county-sum vs national total check (1 % tolerance).
- TEMPO: table shape checked, county sums derived only when every UAT has a value.

## Status semantics
`published` (clean), `partial` (warnings), `stale` (this build failed; previous version kept), `failed`.
Version = `yyyyMMdd-<sha8 of content>`. Unchanged content keeps the old version.
