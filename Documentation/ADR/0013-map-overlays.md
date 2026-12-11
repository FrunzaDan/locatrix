# ADR-0013: Map overlays (stations, events and areas) as a second artifact type

**Status:** Accepted (2026-12-02). Extends ADR-0009.

## Context
Stations, earthquakes and protected areas are points or polygons with their own attributes; they do not fit the
observation table. The app must draw them without knowing the country, source or attribute names.

## Decision
`catalog.overlays[]` lists `OverlayInfo`: geometry (`point` | `polygon`, later `line`, ADR-0045), declared
`properties` (id, name, kind, unit, decimals), `style` (`colorBy` + categories, `sizeBy`), period, status, version,
provenance. Features live in `overlays/<id>/features.geojson` with `id`, `name` and only declared properties.
Overlay builders run after the derived datasets; a failed overlay keeps its previous file, marked stale. Values
Locatrix computes say so; values that cannot be published honestly are left out and reported. Shares derived from
overlay sources are ordinary datasets with a `formula`.

## Consequences
+ A new overlay is one builder; attribution shows whenever a layer is on.
− The GeoPackage source needs Microsoft.Data.Sqlite (MIT) with SQLitePCLRaw (Apache-2.0) and SQLite (public domain).

## Amendments
- **2026-12-02, measures.** `style.measures` lists numeric properties to colour by (e.g. PM10, PM2.5, NO2 annual means
  from dataflow E1a), in the URL as `?measures=<overlay>:<property>`.
- **2026-12-02, value bands.** A numeric property may declare `bands` `{upTo, rating, label}` (good/fair/poor) from a
  cited reference: air quality against Directive 2008/50/EC limits and the 2030 limits of Directive (EU) 2024/2881
  (PM10 35 days; ozone 25 days today, 18 from 2030; SO2/CO per Annex XI; a 2030-only rule exceeded is amber). Worse
  bands are also drawn larger for colour-blind readers.
- **2026-12-02, property groups.** A property may name a `group`; the card hides a group with no value.
- **2026-12-04, wave 13.** Every point overlay carries `uat` and `municipality` (point-in-polygon); points outside the
  country are counted in the build report.
