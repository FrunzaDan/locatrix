# Architecture map

Static-first (ADR-0001): the .NET pipeline writes versioned artifacts and the Angular SPA reads them. The API
and PostGIS come in M2, when the triggers listed in docs/research/04-backend-assessment.md are met.

## platform/ (.NET 10, Locatrix.slnx)
- `Locatrix.Domain`: artifact contract (`Catalog/`, `Geography/`, `Observations/`, `Build/BuildReport.cs`
  with `IssueCodes`). Keep it in sync with `apps/web/src/app/domain/models/*`.
- `Locatrix.Ingestion`:
  - `Text/`: CSV, Romanian numbers, name normalisation
  - `Raw/RawStore`: hashed download cache
  - `Sources/`: CKAN, Eurostat JSON-stat, INS TEMPO, `SourceRegistry` (licences and attribution)
  - `Geography/`: SIRUTA register, `GeoMatcher`, county boundaries (HDX), UAT boundaries (ANCPI, ADR-0011)
  - `Text/XlsxReader.cs`: dependency-free first-sheet .xlsx reader
  - `Datasets/`: one `IDatasetBuilder` per dataset; `Derived/`: ratios of published datasets (ADR-0012)
  - `Overlays/`: one `IOverlayBuilder` per map overlay, `GeoPackageReader` (SQLite) (ADR-0013)
  - `Pipeline/PipelineRunner`: steps are isolated; a failing step doesn't stop the others
  - `Publishing/ArtifactPublisher`: writes JSON, versions, stale handling
- `Locatrix.Cli/Program.cs`: DI wiring plus the `build` command. Register new builders here.

## apps/web/src/app (Angular 22)
- `core/`: shell layout, nav, `APP_CONFIG`
- `domain/`: pure TS models and analytics (`ObservationIndex`, stats, insights), unit-tested
- `data-access/`: `LocatrixDataSource` (abstract) → `StaticDataSource`; signal stores (`CatalogStore`,
  `GeographyStore`, `ObservationStore`); `valueOf()`; `groupIndicators()`
- `shared/ui/`: map, charts, `lx-icon`, status tag, KPI, view-state, indicator select
- `shared/util/`: format, palette, colour scale, export
- `features/`: dashboard, explore, gods-eye (one map + place dossier), datasets (list + `:id`),
  analytics (compare, correlation), admin
- `testing/`: `FakeDataSource` for specs (fictional country "XX")

Rules: features → data-access/shared/domain; shared/ui → domain types only; domain → nothing;
features never import each other.

Artifacts (`countries[].boundarySources` maps a level to the source id of its polygons): `public/data/catalog.json`, `geo/<CC>/entities.json`, `geo/<CC>/boundaries-nuts3.geojson`,
`datasets/<id>/observations.json` (`rows: [indicator, geo, period, value]`),
`overlays/<id>/features.geojson` (listed in `catalog.overlays`), `build-report.json`.
