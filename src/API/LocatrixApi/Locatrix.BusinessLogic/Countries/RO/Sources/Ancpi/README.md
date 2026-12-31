# Ancpi: UAT polygons, UAT area and cadastre

## What it is

The cadastre agency's UAT boundaries, the polygons every point and area is placed in; the UAT area built from them;
the cadastre register stock.

## Sources

- `ancpi-uat` - ANCPI - CC-BY-4.0; `ancpi-cadastre` - ANCPI via data.gov.ro - CC-BY-4.0; `ancpi-cadastre-ogl` - same -
  OGL-ROU-1.0; `hdx-ancpi` - ANCPI, published by OCHA on HDX - CC-BY-IGO.

## Builds

- `ro-uat-area`: km² through `Laea3035`, summed per county and country. Denominator of
  `ro-population-density`.
- `ro-cadastre-uat`: registered stock per UAT by month.

## Known source defects

- Cadastre month = file-name date (stock on the 1st; 2022+ files are titled the month before).
- 2017-10 and 2020-07 are copies, 2020-02 drops about 11 %: left out, warned.
- Bucharest comes as sectors; 2016 files use three old village codes: counted through SIRUTA's parent.
- The registered-area share exceeds 100 % in up to 213 UATs: published uncapped up to 200 % (warning). Above it the area and the
  share are withheld (Pișchia 4,125 %, Brădeni, Călățele, Poiana Vadului, Scărișoara, Medgidia in 2024-02), and also for a county or the
  country whose share such UATs raise by 2 points or more (Romania, Timiș, Sibiu; `AncpiCadastreFile.MaxShare`).
- Nothing after 2024-02 on data.gov.ro.

## Adding to it

A new ANCPI product: a builder here.
