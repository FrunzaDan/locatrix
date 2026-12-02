# Product Requirements Summary

## Vision
Locatrix is a Location Intelligence SaaS platform that aggregates public statistical and geographic data
(Romanian first, then other EU countries), harmonizes it to a consistent geographic reference system, and
lets non-technical users explore, compare, visualize, combine, and export it.

## Target users
- Business analysts (retail expansion, real estate, banking, consulting).
- Public-sector and NGO analysts.
- Journalists and researchers.
- Later: organizations combining their own data with public data.

## Core capabilities
| Area | Capability | Milestone |
|---|---|---|
| Discover | Searchable dataset catalog with metadata, licence, provenance | M1 |
| Explore | Interactive map (choropleth), indicator + period selection, entity details | M1 |
| Visualize | Time-series charts, ranking tables | M1 |
| Compare | Compare entities over time; correlation between two indicators | M1 (basic) |
| Export | CSV / GeoJSON of the current view | M1 |
| Export | Excel, PNG/PDF reports | M2 |
| Granularity | County (NUTS 3) maps; UAT data in tables | M1 |
| Granularity | UAT maps, locality data, spatial joins | M2 |
| Accounts | Auth, organizations, saved views | M2 |
| Private data | Upload CSV/XLSX, geocode/match, combine | M3 |
| Admin | Source and import status, data quality reports | M1 read-only, M2 interactive |

## Non-functional requirements
- **Data integrity**: no invented numbers. Every value traces back to a source file, fetch time, and
  dataset version. Unmatched or invalid rows are reported, never silently dropped.
- **Licensing**: only sources whose licence permits commercial reuse appear in production views.
  Attributions are shown in the UI.
- **Extensibility**: adding a dataset = adding a connector + catalog entry, with no changes to UI features.
- **Country-agnostic**: geography levels, codes, and boundaries come from data/configuration, not code.
- **Performance**: first map render < 2 s on broadband; published views < 5 MB.
- **UX**: modern B2B analytics look, responsive down to tablet, accessible (WCAG 2.1 AA as target).
