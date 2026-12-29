# Anar: rivers, lakes, dams, dykes, the status of waters and wastewater

## What it is

The money still needed for sewers, and the water authority's hydrography as three overlays: `AnarHydrography` reads the shapefile zip, converts Stereo70
(EPSG:3844) to WGS 84 and simplifies. `WaterStatus` reads the Water Framework Directive report and joins it to the shapes by EU code (ADR-0140);
`LinesInPlaces` cuts lines at the UAT boundaries and measures them on the ellipsoid (Cestrin's `RoadLength`).

## Sources

- `anar-hydrography` - Administratia Nationala "Apele Romane" via data.gov.ro - CC-BY-4.0 (commercial use allowed).
- `anar-water-status` - ANAR's Directive 2000/60/EC report and the shapes of its water bodies, and the drinking water intakes (four packages) via data.gov.ro - CC-BY-4.0.
- `anar-flood-zones` - ANAR's flood hazard areas, from its public map service - **non-commercial only**, with a sentence that must be shown (ADR-0143).
- `anar-uwwtd` - ANAR's Directive 91/271/EEC (urban wastewater) report via data.gov.ro - CC-BY-4.0.

## Builds

Overlays `ro-rivers`, `ro-lakes`, `ro-dams`, `ro-dykes`, `ro-river-status`, `ro-lake-status`, `ro-groundwater-status`, `ro-water-intakes` (counted by
`ro-water-intakes-count`); datasets `ro-river-status-km` (ratio
`ro-river-status-share`), `ro-dykes-km`; the overlay `ro-flood-likelihood` (tiles with Igsu's `FloodTiler`); `points` specs `ro-wastewater-plants`, `ro-wastewater-agglomerations`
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
- The holder of a dam or a dyke is never published (it can name a person).
- Water bodies: shapes with an `endlife` before 9999-12-31 were split or dropped and are left out (37 rivers, 7 lakes). The open sea has no ecological status.
- Drinking water intakes: 3,577 records with 5,043 points (a line of wells is one record; ANAR's map service counts the points). 237 have ended. **Names are never published:**
  at least two are of private persons ("Pf …", "Pfa …") and nothing marks them. Five lie outside every UAT polygon.
- Flood zones: 537 of the 1,072 areas for 1 % are the climate change scenario, labelled only "meteorological / climatological": left out. The service answers an error (HTTP 200) for the shapes of 7 rain floods in cities.
  A first download takes about 45 minutes. Some rivers have two or three shapes for one likelihood.
- Dykes: 361 have the year 0 (none shown), 1,216 no importance class and some a dam's category (A-D) or two classes ("II, III"): not stated. Two ids repeat.

## Adding to it

A report for a later year: change `Period` and `ResourceName`, then read every name again; a name of another municipality is reported and not placed. A new layer: a builder in `AnarOverlayBuilders.cs` over `AnarHydrography`.
