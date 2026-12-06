# Pipeline sources (1): files, OSM, air, census

## What it is

Source defects the validation caught (download layer, FileGDB, population grid, Eurostat, USGS, ANPM, ANOFM, OSM, census). More: [pipeline-sources-ins](pipeline-sources-ins.md), [pipeline-sources-county](pipeline-sources-county.md).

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

## Gotchas (source defects the validation caught; keep it)

- RawStore: an HTTP timeout, a body idle for 5 min or an empty HTTP 200 is `SourceUnavailableException` (that step fails,
  the build goes on; only a real Ctrl+C cancels the run); empty bodies are never cached, and a zero-byte cached file is
  fetched again. Large files: `RawFile.OpenRead()`, not `ReadAllBytes()`.
- Downloads are https only. .NET refuses https → http redirects, and Geofabrik's `romania-latest.osm.pbf` has
  redirected to `http://…/romania-<yymmdd>.osm.pbf` since 2026-12. `Remote/HttpsUpgradeRedirectHandler` sits on both
  HTTP clients and asks for a same-host `http://` location over https instead. Any other redirect is returned as it is.
  The cache key stays the stable URL.
- `RawStore` resumes a broken GET from `<key>.bin.part` with `Range` + `If-Range` when the server answers 206, else
  restarts; up to `DownloadAttempts` (3) per call; the partial survives to the next run (ADR-0049). data.gov.ro sends
  `Accept-Ranges` but answers a Range with 200 and the whole file, so there it restarts.

- Eurostat: JSON-stat `status` → `Observation.Flag`, labels from `extension.status.label` → `DatasetDraft.FlagLabels`;
  the publisher lists them in the catalog and warns `source.flag_unknown` for a code without a label (kept, not dropped).
  Codes the source defines as a series break (`DatasetDraft.SeriesBreakFlags`; Eurostat `b`) get `seriesBreak: true`.
- USGS: only `net = us` events (others are CC BY-SA). ANPM D names people: station facts only. ANM: 20 stations lack a location.
- Point overlays (wave 13, ADR-0013 amendment): USGS, ANPM, ANM and OSM builders place each point in ANCPI's UAT
  polygons through the shared `Overlays/UatPlacing` (cached per build; its requests count in the fingerprint); a point
  outside every UAT is kept, counted in one info issue `geo.outside`. ANPM's own text stays as `municipalityReported`.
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
  ADR-0027); a ratio carries a numerator flag only if its spec's `carriedFlags` names it (others reported).
  Counts are `osm-count` specs (`OsmCountBuilder`; every `key=value` must be named in the texts; `OsmPoiSource.Wanted`
  reads all spec filters in one pass); `OsmFacilities` layers reuse a spec's filter (ADR-0036). `ro-osm-health-distance`:
  straight-line km from inhabited grid cells' centres (EPSG:3035, STR-tree) to the nearest hospital/pharmacy, residents
  of border cells shared by area (`PopulationGridBuilder.Pieces`); never call it travel time.
- Census 2021 (`CensusAgeBuilder`, `CensusDwellingsBuilder`; .xls/.xlsx): names only, matched within the county
  (`Countries/RO/UatNameMatcher.Match`, ADR-0046); old spellings and renames in its `Renamed` (reported); `*` = confidential (that age group left out), `-` = 0; INS's county/ROMANIA rows.
  Other per-UAT tables: `CensusTableBuilder` + a `CensusTableSpec` in `CensusTables` (one indicator per column, in-row sums
  checked; layouts `CountyRows` (1.06.2) and `UrbanRuralColumns` (5.29, urban/rural rows checked)); `FindTableFile` also
  finds files without "Tabel-" (`1.06_…xls`, `Tabel_5.29.xlsx`). County only: 7.8 building age (`CensusBuildingAgeBuilder`,
  wave 17): per sheet the total, 4 types, URBAN and RURAL each with 4 types, by 11 periods = 183 indicators; no RURAL in
  Bucharest (no values, never 0); every block sum and counties→ROMANIA checked, reported, never corrected.
