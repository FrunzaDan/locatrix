# Cestrin: road construction programme and roadside services

## What it is

CESTRIN (Centrul de Studii Tehnice Rutiere și Informatică), CNAIR's road technical centre, publishes public ArcGIS
feature services. Wave 23 (ADR-0076) reads the road construction programme (motorways, expressways, bypasses and
national roads in use, under construction and planned) as a line overlay with km per place, and the roadside parking
and service points as `points` overlays.

- `RoadProgrammeSource`: the FeatureServer through the raw store (layer JSON for the last edit, `returnCountOnly`,
  GeoJSON pages of 1,000 by `objectid`; the pages must add up to the count). Stage and class tables, the opening-year
  parser (`ReadOpening`), plain published lengths (`PlainKm`).
- `RoadProgrammeOverlayBuilder` (`ro-road-programme`): every section, coloured by stage, published fields as published,
  opening year read where unambiguous, the length check (over 10 % apart reported, never corrected), simplified to
  about 10 m.
- `RoadProgrammeKmBuilder` (`ro-road-programme-km`, `IDeclaresChecks`: min 0, UAT → county → country sums): lines
  clipped by the full-resolution UAT polygons (`CountryPacks.LowestLevelPolygonsOf`), measured on the GRS 80 ellipsoid
  (`RoadLength`; EPSG:3035 is equal-area and off by up to ~0.7 % for lengths). Within a stage, a part drawn within 15 m
  of a section already taken counts once (`CountOnce`, flat buffer ends). Every UAT gets a value (0 where no section
  runs); period = the year of the download. Ratio spec `Specs/transport/ro-road-programme-density.json`.

## Sources

- `cestrin-road-programme`: ProgramConstructie FeatureServer; licence not stated (empty `licenseInfo` on both ArcGIS
  items, checked 2026-12-08); public information, reusable with credit (Law 179/2022; INS by phone 2026-12-08,
  Research 06).
- `cestrin-roadside`: ParcariPublic, SpatiiServiciiPublic, BenzinariiParcariCNAIRPublic and the fuel stations layer;
  same licence. Agent P.

## Builds

- `ro-road-programme`: 225 sections (2026-12-08), 636 KB GeoJSON (175 KB gzip), no tiles.
- `ro-road-programme-km`: 25 indicators (6 stage totals + the stage × class pairs present, + in-use motorway and
  expressway always), 3,224 places, 3.9 MB; 56 indicator ids declared. In use 2026-12-08: motorways 1,379.2 km,
  expressways 145.1 km.
- `ro-road-programme-density` (ratio spec): motorways and expressways in use per 1,000 km² (`ro-uat-area`).
- Scene `roads-being-built` (`Countries/RO/scenes.json`): the overlay over passenger cars per 1,000 residents by county.
- Roadside layers (`cestrin-roadside`, no code): four `points` specs `ro-cestrin-parking` (927), `-service-areas` (74),
  `-cnair-fuel-parking` (76), `-fuel` (493) in `Countries/RO/Specs/transport/`. Snapshot of 2020 (layers last edited
  2020-04-09, 2020-03-24, 2020-09-07, 2020-04-23); the fuel layer is `BezinariiPublic` (misspelled). Not published:
  `descriere`, `beneficiar`, `avizate_neavizate`. No counts per place.

## Known source defects

- `sursa_geometrie` names the people who sent each drawing; `created_user`, `last_edit_user` are accounts: never read.
  Every feature's created and edited date is the layer's reload (2026-12-07): no date per section.
- The opening year `an_deschidere` is free text: "ANUL 2013", "2024", "30.07.2018" are read; "ESTIMAT …" is planned;
  months ("SEPTEMBRIE 2020"), stages and several dates are unread (each text in the build report). 31 of 83 sections in
  use have no read year, so no series of km opened per year (owner decides).
- `lungime_km` is text: 28 blank or not a plain number ("10.9 KM DRUM EXPRES + 4.02 KM DRUM DE LEGATURA"). 64 of 197
  lines are drawn over 10 % off their published length (mostly schematic planned routes; also A3 object 8291: 15.691
  km stated, 3.22 km drawn).
- Older whole-road lines (objects 1, 57, 66–70, and 8342 under 12124) lie under newer per-section lines of the same
  stage: 137 km counted once. Two features can share one published length (Focșani–Bacău 38.78 km on 8242 and 12534).
- Three planned lines reach beyond the border or into the sea (Prut bridge at Ungheni, Mangalia, Sighetu Marmației
  bypasses): 18.1 km outside every UAT, reported.
- `id_gis` is not unique (999 on 54 features): `objectid` is the feature id.

## How to add

A new CESTRIN layer: a source entry here, then a builder or a `points` spec file. A new programme category or road
rank: a line in `RoadProgrammeSource.StageOfCategory` or `RoadClass` (until then it is "other" and reported).
