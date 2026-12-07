# Cnair: main roads of the noise maps

## What it is

The main roads outside agglomerations that Romania mapped for the strategic noise maps (Directive 2002/49/EC, art. 7,
stage IV): road sections of CNAIR S.A., Timiș County Council, Bihor County Council and Voluntari City Hall, with their
annual traffic and length. `MainRoadsSource` reads the GeoPackage (`Core/Formats/GeoPackageReader`, no new package) and
converts EPSG:3035 to WGS 84 (`Core/Geography/Laea3035`); `MainRoadsOverlayBuilder` publishes the line overlay.
Not a value per place (plan Q11).

## Sources

- `cnair-main-roads` - Ministerul Mediului, Apelor și Pădurilor via data.gov.ro (package
  `drumurile-principale-din-romania-din-afara-aglomerarilor-art-7-din-directiva-2002-49-ce`) - CC-BY-4.0, commercial
  use allowed; checked 2026-12-06. The publisher asks users to mark every change and not to present changed data as
  official: the attribution and the overlay's notes say so.

## Builds

Overlay `ro-cnair-main-roads` (299 sections; one GeoJSON file simplified to about 10 m, 256 KB, no tiles).

## Known source defects

- No owner per section: the four administrators are credited together; the category (motorway, national, county,
  other) is read from the road number's prefix.
- The traffic year is not stated: the period is the noise-map stage (IV, 2022); file version 2024 (last change 2024-04-12).
- Annual traffic flow is vehicles per year; the daily average (/365) is computed by Locatrix.
- Stated lengths with a decimal slip (A1 km 309.235-312.246: 30,110 m; DN6 km 233-238.35: 53,500 m; DN19
  km 117.62-127.85: 1,023 m): when the name's km range and the line both differ by over 25 %, the length is left out
  (`value.invalid`). Lines over 25 % off a length the km range confirms (A11, DN3B, DJ691) stay (`value.out_of_range`).
- Codes VO_ (bypasses), CB, CORA and C65F are not national-numbering prefixes: shown as "other".

## Adding to it

A new release (2027, stage V): rebuild with `build --only ro-cnair-main-roads` and update the period and notes in
`MainRoadsOverlayBuilder`. Another noise-map layer: a loader and a builder here, registered in `CnairModule`.
