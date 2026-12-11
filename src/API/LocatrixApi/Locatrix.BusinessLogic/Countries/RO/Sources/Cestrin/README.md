# Cestrin: road construction programme and roadside services

## What it is

CESTRIN (Centrul de Studii Tehnice Rutiere și Informatică, CNAIR's road technical centre) publishes ArcGIS feature
services (ADR-0076). `RoadProgrammeSource` pages the road construction programme (motorways, expressways, bypasses,
national roads in use, under construction and planned; pages must add up to `returnCountOnly`).
`RoadProgrammeOverlayBuilder` draws every section by stage (simplified to about 10 m). `RoadProgrammeKmBuilder`
clips lines by the full-resolution UAT polygons and measures on the GRS 80 ellipsoid (EPSG:3035 is off by up to
~0.7 % for lengths); within a stage a part within 15 m of a section already taken counts once. Every UAT gets a value.

## Sources

- `cestrin-road-programme`: ProgramConstructie FeatureServer; licence not stated (empty `licenseInfo` on both ArcGIS
  items, checked 2026-12-08); public information, reusable with credit (Law 179/2022; INS by phone 2026-12-08,
  Research 06).
- `cestrin-roadside`: ParcariPublic, SpatiiServiciiPublic, BenzinariiParcariCNAIRPublic and the fuel layer; same
  licence.

## Builds

- `ro-road-programme` (overlay, 225 sections on 2026-12-08, no tiles).
- `ro-road-programme-km`: stage totals and stage × class pairs per place. In use 2026-12-08: motorways 1,379.2 km,
  expressways 145.1 km. Ratio `ro-road-programme-density` (per 1,000 km²). Scene `roads-being-built`.
- Roadside `points` specs: `ro-cestrin-parking` (927), `-service-areas` (74), `-cnair-fuel-parking` (76), `-fuel` (493);
  a 2020 snapshot (layers last edited 2020-03-24 to 2020-09-07). Not published: `descriere`, `beneficiar`,
  `avizate_neavizate`.

## Known source defects

- `sursa_geometrie` names the people who sent each drawing; `created_user`, `last_edit_user` are accounts: never read.
  Every feature's dates are the layer's reload (2026-12-07): no date per section.
- `an_deschidere` is free text: "ANUL 2013", "2024", "30.07.2018" are read; "ESTIMAT …" is planned; months, stages and
  several dates are unread (listed in the report). 31 of 83 sections in use have no year, so no km opened per year.
- `lungime_km` is text: 28 blank or not a plain number. 64 of 197 lines are drawn over 10 % off their stated length
  (reported, never corrected; e.g. A3 object 8291: 15.691 km stated, 3.22 km drawn).
- Older whole-road lines (objects 1, 57, 66–70, 8342 under 12124) lie under newer per-section lines: 137 km counted
  once. Two features can share one length (Focșani–Bacău 38.78 km on 8242 and 12534).
- Three planned lines leave the country (Prut bridge at Ungheni, Mangalia, Sighetu Marmației): 18.1 km outside every
  UAT, reported.
- `id_gis` is not unique (999 on 54 features): `objectid` is the id. The fuel layer is named `BezinariiPublic`.

## Adding to it

A new layer: a source entry, then a builder or a `points` spec. A new category or road rank:
`RoadProgrammeSource.StageOfCategory` or `RoadClass` (until then "other", reported).
