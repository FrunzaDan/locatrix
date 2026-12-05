# Research 10-3: Copernicus Urban Atlas, functional urban areas (2026-12-05)

Research only. Read via search results 2026-12-05; the Copernicus and EEA pages returned HTTP 503, so details below
come from search snippets of those pages and are **partly unverified**.

- **Publisher:** Copernicus Land Monitoring Service (EEA/EU). Product page https://land.copernicus.eu/en/products/urban-atlas;
  2021 edition https://land.copernicus.eu/en/products/urban-atlas/urban-atlas-2021; EEA record
  https://sdi.eea.europa.eu/catalogue/srv/api/records/c82fc17a-a100-4cc8-b1a8-9d3566f57581.
- **What is there:** land cover / land use polygons for Functional Urban Areas (FUA) with over 50,000 inhabitants in
  EEA38 + UK (788 FUAs in the 2018 edition); editions 2006, 2012, 2018, 2021 (2021 is three-yearly). Vector, per-FUA
  pre-packaged FlatGeobuf files plus one archive of all FUAs (2021). EEA also hosts per-city Romanian zips for the
  older edition (Cluj-Napoca ro002l, Braila ro005l). Which Romanian FUAs exist: not confirmed (expected: the larger cities).
  Size: not measured. Minimum mapping unit and classes: not read here.
- **Licence:** snippets say Copernicus data are offered "full, open and free" under Delegated Regulation (EU)
  1159/2013, with registration and licensing conditions; an older record says download "requires authentication".
  Exact licence text and commercial-use wording not read. Copernicus normally allows commercial use with
  attribution; verify before building.
- **Live / CORS / key:** not live. Download may need a free account (we may not create one; owner question).
- **Join:** polygons, not UAT keys. Overlay with UAT polygons (ANCPI boundaries) to compute, per UAT, share of area by
  class and urban fabric. A FUA is not a UAT: commuting zones cut across UATs, so show as an overlay and as
  "share of the UAT inside an FUA", not as a place.
- **Overlap in the repo:** CORINE (01-data-sources.md already notes Urban Atlas as a product) covers all UATs at 25 ha
  units; Urban Atlas is finer (about 0.25 ha urban) but only for cities.
- **Personal data:** none.
- **Recommendation: later.** Useful for urban sprawl and green space per city UAT. Owner question: may a
  free Copernicus account be created to download, and are city-only indicators acceptable (blank for rural UATs)?
