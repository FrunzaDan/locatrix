# Cestrin: road construction programme and roadside services

## What it is

CESTRIN (Centrul de Studii Tehnice Rutiere și Informatică, CNAIR's road technical centre) publishes ArcGIS feature
services (ADR-0076). `RoadProgrammeSource` pages the road construction programme (motorways, expressways, bypasses,
national roads in use, under construction and planned; pages must add up to `returnCountOnly`).
`RoadProgrammeOverlayBuilder` draws every section by stage (simplified to about 10 m). `RoadProgrammeKmBuilder`
clips lines by the full-resolution UAT polygons and measures on the GRS 80 ellipsoid; within a stage a part within 15 m of a section already taken counts once. Every UAT gets a value.

## Sources

- `cestrin-road-programme`: ProgramConstructie FeatureServer; licence not stated (empty `licenseInfo` on both ArcGIS
  items); public information, reusable with credit (Law 179/2022).
- `cestrin-roadside`: ParcariPublic, SpatiiServiciiPublic, BenzinariiParcariCNAIRPublic and the fuel layer; same
  licence.

## Builds

- `ro-road-programme` (overlay, no tiles).
- `ro-road-programme-km`: stage totals and stage × class pairs per place. Ratio `ro-road-programme-density` (per 1,000 km²). Scene `roads-being-built`.
- `ro-road-opened-km` (annual): `road_opened_km`, km of sections in use by the year their `an_deschidere` text
  states. Sections with no read year are in no year: their km are in the dataset's note and listed in the build report (`opening.km_without_year`).
- Roadside `points` specs: `ro-cestrin-parking`, `-service-areas`, `-cnair-fuel-parking`, `-fuel`;
  a 2020 snapshot (layers last edited 2020-03-24 to 2020-09-07). Not published: `descriere`, `beneficiar`,
  `avizate_neavizate`.

## Known source defects

- `sursa_geometrie` names the people who sent each drawing; `created_user`, `last_edit_user` are accounts: never read.
  Every feature's dates are the layer's reload: no date per section.
- `an_deschidere` is free text; "ESTIMAT …" is planned; texts with several years or stages are unread (listed in the
  report).
- `lungime_km` is text: 28 blank or not a plain number. 64 of 197 lines are drawn over 10 % off their stated length
  (reported, never corrected).
- Older whole-road lines (objects 1, 57, 66–70, 8342 under 12124) lie under newer per-section lines: counted
  once. Two features can share one length.
- Three planned lines leave the country: 18.1 km outside every
  UAT, reported.
- `id_gis` is not unique (999 on 54 features): `objectid` is the id. The fuel layer is named `BezinariiPublic`.

## Adding to it

A new layer: a source entry, then a builder or a `points` spec. A new category or road rank:
`RoadProgrammeSource.StageOfCategory` or `RoadClass` (until then "other", reported).
