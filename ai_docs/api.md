# API (.NET data pipeline)

## What it is

The backend in `src/API/LocatrixApi/`: a console pipeline (no HTTP API until M2) that builds and publishes
every dataset, boundary level and overlay. Layered like the sibling repos (ADR-0014).

## Key files / paths

- `Locatrix.Domain/`: artifact contract records; keep in sync with `src/UI/src/app/interfaces/*`.
- `Locatrix.BusinessLogic/`: `Abstractions/` (`IRawStore`, `IArtifactStore`), `Sources/` (CKAN, Eurostat
  JSON-stat, INS TEMPO, `SourceRegistry`), `Text/` (CSV, XLSX, XLS via ExcelDataReader, Romanian numbers, names), `Geography/`,
  `Datasets/`, `Derived/`, `Overlays/` (+ `GeoPackageReader`, `OverlayTiling`), `Tiles/` (ADR-0016: `TileMath`,
  `MvtEncoder`, `VectorTiler` (+ `TileCoverage` for shared borders), `PmTilesWriter`; no NuGet), `Pipeline/PipelineRunner` (steps isolated),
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
   Too large for memory (IGSU floods, ADR-0017): the builder cuts its own tiles and returns `OverlayBuildOutput.Archive`
   (+ `FeatureCount`); ranked categories declare `severity` 1–3 (worse ramp + warning icon in the app).

## FileGDB (ADR-0017)

- `Sources/FileGdb/`: read-only, streamed from the cached zip; v10 uncompressed tables, 32-bit ids, 2D polygons, coded
  domains from `GDB_Items`. Anything else throws `FileGdbNotSupportedException` (fails the step, never guesses).
- `Overlays/FloodZones/FloodZoneAnalysis`: one cached run per source file feeds `ro-flood-zones` (tiles) and
  `ro-flood-zone-share` (UAT shares). Fixture: `Locatrix.Tests/Fixtures/igsu-nz-sample.gdb.zip` (8 real rows).
- `Sources/Gisco/CensusGridSource` (INS's 2021 1 km grid, GISCO per-country CSV) → `PopulationGridBuilder`
  (`ro-population-grid-uat`, ADR-0022): UATs projected with `Geography/Laea3035` (EPSG:3035, IOGP formulas), cut by
  the 1 km squares, border cells shared by area; inhabited area, population-weighted density, residents in cells of
  ≥ 300 / ≥ 1,500 inhabitants (EU 2019/1130 thresholds only, not DEGURBA). `PopulationGridOverlayBuilder`
  (`ro-population-grid`): inhabited cells as tiles z6–10 with five density classes (`style.ordered`), GeoJSON =
  one merged outline per class.

## Geography (ADR-0003)

- `GeoMatcher`: exact code → normalised name → alias → `?` wildcard → unmatched (reported, never dropped).
- UAT id = `RO_<SIRUTA code>` (`SirutaRegister.UatId`), never SIRUTA's `LAU` column (malformed for 3 UATs, info
  `geo.lau_code`); `FormerUatIds` keeps ids published before (ADR-0023); a malformed id fails the geography step.
- NFD normalisation handles ş/ș, ţ/ț. SIRUTA via CKAN; fails unless 42 counties. Locality → UAT:
  `GeographyReference.UatForSiruta`. UAT tiles: `BoundaryTiling` (zoom 0–10, coverage-simplified per zoom) +
  bounds file, published by `PublishBoundaryTiles` on every build (+8 s). Boundaries: one step per level; a failed level keeps its file. Simplify
  a level with `CoverageSimplifier`; repair source polygons with `GeometryFixer` first and report it.

## Gotchas (source defects the validation caught; keep it)

- RawStore: an HTTP timeout or an empty HTTP 200 is `SourceUnavailableException` (that step fails, the build goes on;
  only a real Ctrl+C cancels the run); empty bodies are never cached, and a zero-byte cached file is fetched again.

- Eurostat: JSON-stat `status` → `Observation.Flag`, labels from `extension.status.label` → `DatasetDraft.FlagLabels`;
  the publisher lists them in the catalog and warns `source.flag_unknown` for a code without a label (kept, not dropped).
  Codes the source defines as a series break (`DatasetDraft.SeriesBreakFlags`; Eurostat `b`) get `seriesBreak: true`.
- USGS: only `net = us` events (others are CC BY-SA). ANPM D names people: station facts only. ANM: 20 stations lack a location.
- ANPM E1a: validity 1/2/3; means only with 90 % capture; bad or repeated values reported, never averaged.
  Ozone (`OzoneOf`): Annex VII 8-hour means and summer-month rule, not the 90 % rule; times as written (+02:00).
  CO is in mg.m-3 (`UnitOf`); SO2/CO/benzene use the 90 % rule; `Daily8HourMaxima` serves ozone and CO.
  BaP/As/Cd/Ni (ng.m-3) and Pb: sampled days only, unsampled days are −1: `SampledSummary` (valid days / calendar year ≥ Annex IV time coverage by assessment type).
- ANOFM: licence per package (CC BY 4.0 → `anofm`, OGL-ROU-1.0 `uk-ogl` → `anofm-ogl`, else skipped); two CSV layouts, odd county names, May 2019 wrong file, 2019-02..11 national rate repeated
  (`RejectRepeatedCountyRates`), county sum vs national total (1 %). TEMPO: shape checked; county sums only when complete;
  `TempoClient` retries HTTP 5xx twice (5 s, 10 s), never a timeout or an empty answer.
- OSM (ADR-0018): `Sources/Osm/OsmPbfReader` + `OsmPoiExtract` read Geofabrik's PBF; `OsmPoiSource` (singleton) reads it
  once per build and locates points in the UAT polygons for every OSM artifact. ODbL artifacts set `Licence` on the draft
  (ratios inherit it). Never publish contact/note tags; operators only if an organisation or recurring (`OsmLayers`).
  A count of 0 keeps its value but gets Locatrix's flag `unmapped` ("none mapped in OpenStreetMap", `coverageGap`,
  ADR-0027); a ratio carries a numerator flag only if its `RatioDefinition.CarriedFlags` names it (others reported).
- Census 2021 (`CensusAgeBuilder`, `CensusDwellingsBuilder`; .xls/.xlsx): names only, matched within the county
  (`MatchUat`); old spellings and renames in `Renamed` (reported); `*` = confidential (that age group left out), `-` = 0; INS's county/ROMANIA rows.
- TEMPO "category, county, locality" matrices: `TempoLocalityBuilder` (a spec per dataset; INS's TOTAL rows for
  county/country). The pivot omits zeros: 0 only for listed localities, and only when the county total matches.
  `Option: null` = no category dimension (POP201D); a dimension without "Total" is added up only if named in `SumOver`.
  `FirstYear` per spec (default 2015; GOS106B/GOS110A/SAN102C 1990, SAN101B 1995); before 2015 a 0 only from the UAT's
  first row (UATs created later have no earlier rows). Queries over `MaxCells` (20,000) are split by category, then year.
  The pivot writes a comma in a label as a space (SAN102C): categories are matched by `NameNormalizer.Key`; an indicator
  with no national value is reported (`source.no_values`). The pivot can hang for hours or answer an empty 200 (2026-12-03).
- MDLPA local budgets (`LocalBudgetSource` reads 1999–2014 (OGL archive) + 2024 (CC BY) once; 10 `LocalBudgetBuilder`
  specs: UAT and county council × headline / revenue / titles / chapters / 1999–2005). One `BudgetLayout` per year range
  (`LocalBudgetLayouts`): columns found by the number or code row and checked by heading words (code only as a reported
  fallback); a line whose meaning changed gets a new id (ADR-0021). 1999–2004 "milioane lei" ×100 (ROL→RON, Law 348/2004).
  Bucharest = sheet total; county = B+C+D; council = row A; national council value = Σ 41 councils per line (all needed;
  `derivedLevels: [country]`), checked against "total CJ". Rows matched by SIRUTA, else name, else a cited rename
  (`LocalBudgetRenames`, one law per row), else a unique loose match (old spellings, prefixes, abbreviations), all reported.
- County series from data.gov.ro (`Datasets/CountySeries` helper: licence check per package, county match, national-total
  check): DRPCIV vehicles (OGL-ROU-1.0, `drpciv-vehicles`; 22 MB CSVs per year, make/model rows only added up), Ministry of
  Health hospitals (.xls), CNAS doctors per CAS (quarterly .xlsx; the AOPSNAJ house is national only, `geo.not_a_county`).
  Ratios come in pairs: per resident (Eurostat `ro-population-nuts3`, 1 January of the same year) and per inhabitant by
  domicile (INS `ro-population-uat`; a 31 December stock takes 1 January of the next year), so 2026 gets values. Gotchas:
  DRPCIV 2012–2014 CSVs are dated from the resource description (year must match the name); the age workbooks title some
  sheets with a county number or code ("40", "BH"); old MS/yearbook files use OGL-ROU-1.0 (`ms-hospitals-ogl`); yearbook
  signs per INS's legend (`HealthUnitsHistoryBuilder.Signs`: "-" not applicable, "..." not available) are no value, never 0,
  reported per sign; family doctors per 10,000 (`ro-cnas-family-doctors-per-10k`): no direction (no cited norm); CNAS income tables publish a county mean only if every class/specialty is
  consistent (min ≤ mean ≤ max), and a table repeating the previous quarter in every row is dropped.
- Exam results (`ExamResultsBuilder`, ADR-0020): per-candidate records → totals only; < 10 candidates withheld plus
  secondary suppression (`privacy.withheld`). Licence per package (CC BY → `edu-exam-results`, uk-ogl →
  `edu-exam-results-ogl`). Files: XLSX/CSV(UTF-16, `;`, tab, comma with split decimal commas)/ODS via `ExamTables.Read`.
  SIIIR → network of the exam's school year (2013–2020 exports too; nearest year as fallback); a school in no UAT →
  county by SIIIR prefix (observed rule, re-checked each build). Bac sessions 1/2 = separate indicators, never added.
  Bac 2015 s2 gives internal school numbers: `ExamSchoolCodeMap` links them to SIIIR via session 1 candidate codes;
  published only if one-to-one (not so far: `exam.school_code_map`).
- POP107D (`ro-population-uat`) from 1992; 2015+ keeps its original query. Where a county has UATs without a value (created
  later), INS's county/national TOTAL row is published (`value.ins_total_used`); complete sums are checked against it.
