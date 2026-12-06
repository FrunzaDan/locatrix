# Ancpi: UAT polygons, UAT area and cadastre

## What it is

The cadastre agency's UAT boundaries are the polygons every point and area in Locatrix is placed in (`ancpi-uat`).
This folder also builds the UAT area from them (`UatAreaBuilder`) and the cadastre register stock
(`AncpiCadastreBuilder`, `AncpiCadastreFile`).

## Sources

- `ancpi-uat` - ANCPI - CC-BY-4.0; `ancpi-cadastre` - ANCPI via data.gov.ro - CC-BY-4.0; `ancpi-cadastre-ogl` -
  the same via data.gov.ro - OGL-ROU-1.0; `hdx-ancpi` - ANCPI, published by OCHA on HDX - CC-BY-IGO.

## Builds

- `ro-uat-area`: ANCPI polygons through `Core/Geography/Laea3035` to km2, summed per county and country; checked
  against INS AGR101B (+0.001 %). `ro-population-density` divides POP107D from 2011 by it.
- `ro-cadastre-uat`: registered stock per UAT by month.

## Known source defects

- Cadastre: the month is the file-name date (stock on the 1st; 2022+ files are titled the month before).
- 2017-10 and 2020-07 are copies and 2020-02 drops about 11 %: left out, with warnings.
- Bucharest comes as its sectors, and 2016 files use three old village codes: counted through SIRUTA's parent.
- The registered-area share exceeds 100 % in up to 213 UATs and is published uncapped (warning).
- Nothing after 2024-02 on data.gov.ro.
- `ro-uat-land-fund` (INS AGR101B, official area and land use, ha, 1990-2014, frozen) stands next to `ro-uat-area`
  and does not replace it; see [Ins/Tempo](../Ins/Tempo/README.md).

## Adding to it

A new cadastre month: the file name carries the date (see above); a new ANCPI product: a builder here.
