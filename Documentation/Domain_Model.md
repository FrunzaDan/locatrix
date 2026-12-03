# Domain Model (initial)

Mirrored in C# (`src/API/LocatrixApi/Locatrix.Domain`) and TypeScript (`src/UI/src/app/interfaces`).

## Catalog

```
Source
  id                 "eurostat" | "ins-tempo" | "anofm" | "ins-siruta" | "hdx-ancpi" ...
  name, publisher, url
  licence            Licence { id, name, url, commercialUse: bool }
  attribution        text that must be shown when data is displayed

Dataset
  id                 stable slug, e.g. "ro-population-nuts3"
  title, description, category (Category), tags[]
  sourceIds[]        provenance at source level
  countryCode        "RO"
  geoLevels[]        levels observations exist at, e.g. ["lau","nuts3"]
  temporalResolution "annual" | "quarterly" | "monthly" | "snapshot"
  updateFrequency    expected publisher cadence (text)
  periods[]          ISO periods available: "2024", "2024-Q2", "2024-06"
  indicators[]       IndicatorDefinition[]
  entityCount        distinct geo entities with data
  observationCount
  status             "published" | "partial" | "failed"
  version            "<yyyyMMdd>-<sha8 of normalized content>"
  observationsPath   relative path to the visualization-ready artifact
  provenance         { sourceUrls[], retrievedAt, sourceUpdatedAt?, geographyEdition, notes[] }

IndicatorDefinition
  id                 unique within dataset, e.g. "unemployment_rate"
  name, description
  unit               "persons" | "percent" | "EUR" | "EUR per inhabitant" | ...
  aggregation        "sum" (additive) | "none" (rates, ratios, per-capita)
  decimals
  derivedLevels[]    levels whose values were computed by Locatrix (not published by the source)

Category  demographics | economy | labour | education | health | infrastructure |
          housing | environment | transport | administration | tourism
```

## Geography

```
Country       { code, name, geographyEdition, levels: GeoLevelInfo[] }
GeoLevelInfo  { id: GeoLevel, name, hasBoundaries }
GeoLevel      "country" | "nuts1" | "nuts2" | "nuts3" | "lau" | "locality"

GeoEntity
  id            canonical: "RO", "RO121", "RO_1017"
  countryCode
  level         GeoLevel
  name          display name (modern Romanian diacritics ș/ț)
  parentId      next level up, or null
  codes         { siruta?, nuts?, lau?, countyCode?, ochaPcode? }
  kind?         national type label, e.g. "municipiu", "oraș", "comună"
  urban?        bool (from SIRUTA MED)
  formerIds?    ids it was published under before; links naming them open it (ADR-0023)
```
Milestone 2 adds `validFrom/validTo`, `GeographyEdition`, `GeoChange { type: split|merge|rename|promote,
from[], to[], effectiveDate, legalAct }` and geometry storage in PostGIS.

## Observations

```
Observation   { indicatorId, geoId, period, value: number | null, flag?: string }
```
Published as rows `[indicator, geo, period, value]` to keep files small. Missing values are omitted
rather than null. A fifth `flag` column carries the source's status code (Eurostat `p` provisional, `e` estimated,
`b` break in time series) when any value has one; the dataset's catalog `flags` give each code's label in the
source's words (ADR-0009 amendment, 2026-12-02).

## Build report

```
BuildReport   { generatedAt, datasets: DatasetBuildResult[] }
DatasetBuildResult
  datasetId, status, startedAt, durationMs
  rowsRead, rowsPublished
  issues: Issue[]   Issue { severity: info|warning|error, code, message, context? }
```
Issue codes in use: `geo.unmatched`, `geo.ambiguous`, `value.invalid`, `value.out_of_range`,
`source.missing_period`, `source.missing_resource`, `source.http_error`, `source.schema_changed`,
`duplicate.observation`, `privacy.withheld` (info: values from fewer than 10 people not published, ADR-0020).

## Private datasets (Milestone 3, design notes)
- `Dataset.ownerOrganizationId` (null = public). The same Indicator/Observation model applies.
- Upload flow: file → raw store → column mapping (geo column + scheme, period column, measures) →
  GeoMatcher (same code path as public data) → match report for user review → publish to tenant scope.
- Combining = joining observations on `(geoId, period)` across datasets. This is already how Analytics works.
