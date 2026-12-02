# Data pipeline

## Add a dataset
1. Verify the source first: URL, format, licence, commercial use, geography codes. Record it in
   docs/research/01-data-sources.md and add the source to `Sources/SourceRegistry.cs`.
2. Implement `IDatasetBuilder` in `Locatrix.Ingestion/Datasets/`. Return a `DatasetDraft` with indicators
   (unit, `Aggregation.Sum` or `None`, decimals, `DerivedLevels` for values Locatrix computes), observations,
   source URLs, `RetrievedAt` (from the raw file), and notes.
3. Register it in `Locatrix.Cli/Program.cs`. Make parsers `public static` and add xUnit tests with real
   sample lines (`tests/Locatrix.Ingestion.Tests`).
4. Run `build --only <id>`, then read `build-report.json` and check values by hand against the source.
5. The frontend needs no change; the catalog drives it.

## Geography (ADR-0003)
- IDs: country `RO`, county = NUTS 3 code (`RO121`), UAT = `RO_<SIRUTA>`.
- `GeoMatcher` order: exact code → normalised name → alias (`RomanianGeoAliases`) → `?` wildcard → unmatched.
  Unmatched names are reported, never dropped silently.
- Names: NFD normalisation handles ş/ș and ţ/ț. SIRUTA edition is discovered via CKAN; the pipeline fails if
  there are not 42 counties.
- A locality SIRUTA code (level 3, e.g. a school's village or a Bucharest sector) maps to its UAT with
  `GeographyReference.UatForSiruta`.
- Boundaries: one step per level (`boundaries-nuts3`, `boundaries-lau`); a failed level keeps its previous file.
  Simplify a whole level with `CoverageSimplifier` so neighbours keep shared borders; repair invalid source
  polygons with `GeometryFixer` first (it crashes otherwise) and report the repairs.

## Validation that caught real source defects (keep it)
- ANOFM: two CSV layouts (`;` with RO numbers, `,` with EN numbers); `CARA?-SEVERIN`, `MUN. BUC.`, `SATU M.`;
  May 2019 has the wrong file; 2019-02..11 repeat the national rate on every county row
  (`RejectRepeatedCountyRates`); county-sum vs national total check (1 % tolerance).
- TEMPO: table shape checked, county sums derived only when every UAT has a value.

## Status semantics
`published` (clean), `partial` (warnings), `stale` (this build failed; previous version kept), `failed`.
Version = `yyyyMMdd-<sha8 of content>`. Unchanged content keeps the old version.
