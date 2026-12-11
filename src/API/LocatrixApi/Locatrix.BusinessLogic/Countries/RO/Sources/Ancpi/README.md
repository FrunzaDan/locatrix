# Ancpi: UAT polygons, UAT area and cadastre

## What it is

The cadastre agency's UAT boundaries, the polygons every point and area is placed in; the UAT area built from them;
the cadastre register stock.

## Sources

- `ancpi-uat` - ANCPI - CC-BY-4.0; `ancpi-cadastre` - ANCPI via data.gov.ro - CC-BY-4.0; `ancpi-cadastre-ogl` - same -
  OGL-ROU-1.0; `hdx-ancpi` - ANCPI, published by OCHA on HDX - CC-BY-IGO.

## Builds

- `ro-uat-area`: km² through `Laea3035`, summed per county and country; vs INS AGR101B +0.001 %. Denominator of
  `ro-population-density`.
- `ro-cadastre-uat`: registered stock per UAT by month.

## Known source defects

- Cadastre month = file-name date (stock on the 1st; 2022+ files are titled the month before).
- 2017-10 and 2020-07 are copies, 2020-02 drops about 11 %: left out, warned.
- Bucharest comes as sectors; 2016 files use three old village codes: counted through SIRUTA's parent.
- The registered-area share exceeds 100 % in up to 213 UATs: published uncapped (warning).
- Nothing after 2024-02 on data.gov.ro.
- `ro-uat-land-fund` (INS AGR101B, 1990-2014, frozen) stands next to `ro-uat-area`; see [Ins/Tempo](../Ins/Tempo/README.md).

## Adding to it

A new ANCPI product: a builder here.
