# Cnair: main roads of the noise maps

## What it is

Main roads outside agglomerations mapped for the strategic noise maps (Directive 2002/49/EC art. 7, stage IV):
sections of CNAIR S.A., Timiș and Bihor County Councils and Voluntari City Hall, with annual traffic and length. Read
from a GeoPackage in EPSG:3035. A line overlay, not a value per place.

## Sources

- `cnair-main-roads` - Ministerul Mediului, Apelor și Pădurilor via data.gov.ro (package
  `drumurile-principale-din-romania-din-afara-aglomerarilor-art-7-din-directiva-2002-49-ce`) - CC-BY-4.0, commercial
  use allowed; checked 2026-12-06. Changes must be marked and not shown as official: attribution and notes say so.

## Builds

Overlay `ro-cnair-main-roads` (299 sections, about 10 m simplification, no tiles).

## Known source defects

- No owner per section: the four administrators are credited together; the category comes from the road number's
  prefix. VO_ (bypasses), CB, CORA and C65F are not national prefixes: "other".
- The traffic year is not stated: period = stage IV (2022); file version 2024 (last change 2024-04-12).
- Traffic is vehicles per year; the daily average (/365) is Locatrix's.
- Lengths with a decimal slip (A1 km 309.235-312.246: 30,110 m; DN6 km 233-238.35: 53,500 m; DN19 km 117.62-127.85:
  1,023 m): when both the km range and the line differ by over 25 %, the length is left out (`value.invalid`). Lines
  over 25 % off a length the km range confirms (A11, DN3B, DJ691) stay (`value.out_of_range`).

## Adding to it

A new release (stage V): `build --only ro-cnair-main-roads` and update period and notes in `MainRoadsOverlayBuilder`.
