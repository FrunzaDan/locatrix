# Anar: rivers, lakes, dams and wastewater

## What it is

The money still needed for sewers, and the water authority's hydrography as three overlays: `AnarHydrography` reads the shapefile zip, converts Stereo70
(EPSG:3844) to WGS 84 and simplifies.

## Sources

- `anar-hydrography` - Administratia Nationala "Apele Romane" via data.gov.ro - CC-BY-4.0 (commercial use allowed).
- `anar-uwwtd` - ANAR's Directive 91/271/EEC (urban wastewater) report via data.gov.ro - CC-BY-4.0.

## Builds

Overlays `ro-rivers`, `ro-lakes`, `ro-dams`; `points` specs `ro-wastewater-plants`, `ro-wastewater-agglomerations`
(`Sources/Tabular`). Dataset `ro-wastewater-investment-need` (`WastewaterInvestmentBuilder`): the cost of the sewers still missing, per UAT, from the
Article 17 file of 2022.

## Known source defects

- Stereo70 to WGS 84: oblique stereographic plus EPSG:15995 (about 3 m).
- ANAR's Danube length is 1,873 km: shown as the source's figure.
- Importance categories outside A-D and classes outside I-V are "not stated" (warnings).
- Dam CD_1185 "Pozitie lipsa în REBAR" (position missing) sits at 46.2° S: a dam more than 0.5° outside the country's
  bbox is left out with a `value.invalid` warning (`OutsideCountry`).
- Article 17 file: an area's code holds a SIRUTA code. 14 of 1,164 are placed elsewhere than their code says (newer communes, wrong or unknown codes) and 28 on no
  UAT (several municipalities, or code and name disagree): `Elsewhere` and `CountyOnly`, read by hand against the coordinates of the Article 15 file.
- The Article 15 file of 2022 has the NUTS codes of Satu Mare and Sălaj swapped; they are not read.
- The dam holder is never published (it can name a person).

## Adding to it

A report for a later year: change `Period` and `ResourceName`, then read every name again; a name of another municipality is reported and not placed. A new layer: a builder in `AnarOverlayBuilders.cs` over `AnarHydrography`.
