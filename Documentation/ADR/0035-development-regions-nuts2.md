# ADR-0035: Development regions (NUTS 2) as a third boundary level, dissolved from the counties

**Status:** Accepted (2026-12-04, wave 9, roadmap C2 + C3)

## Context
- Romania's 8 development regions (Law 315/2004) are the NUTS 2 units RO11–RO42 (NUTS 2024, Reg. (EU) 2023/674;
  unchanged in the NUTS 2027 amendment, Reg. (EU) 2026/195). Many Eurostat tables stop at NUTS 2: life expectancy,
  educational attainment, LFS employment and unemployment, poverty risk, R&D, household income.
- The geography had country, 42 counties (NUTS 3) and 3,181 UATs (LAU). `GeoLevels.Nuts2` already existed; the app
  assumed the boundary levels are exactly a coarse/fine drill-down pair (`levels[0]`, `levels[1]`).
- The NUTS codes nest by prefix (`RO321` → `RO32`), checked against GISCO `NUTS_AT_2024.csv` on 2026-12-04.

## Options
1. **Region polygons from HDX `cod-ab-rou` adm1** (CC BY-IGO, same package): a second layer file to match by name,
   simplified on its own, so its edges would not meet the county edges exactly.
2. **Dissolve the simplified county coverage** with NetTopologySuite's `CoverageUnion`: no new file, no new licence;
   the region outline is the counties' outer edge, vertex for vertex.
3. GISCO NUTS 2 polygons: non-commercial only (ADR-0004). Rejected.
4. NUTS 1 (4 macro-regions) as well: no administrative role, few tables add value over NUTS 2. Skipped for now.

## Decision
Option 2.
- **Entities.** `Countries/RO/DevelopmentRegions` lists the 8 regions (Eurostat names) and derives each county's region
  from its NUTS code. A county outside the list or a region without counties is `source.schema_changed` and publishes no
  regions. Regions have parent `RO` and `codes.nuts`; counties keep parent `RO` (no new parent links, so nothing that
  reads county parents changes). They follow the country in `entities.json`.
- **Boundaries.** `RegionBoundaryBuilder` (`boundaries-nuts2`) reads `CountyBoundaryBuilder.LoadCoverageAsync` and
  unions each region's counties. Four HDX county rings touch themselves (Argeș, Vâlcea, Cluj, Alba); the coverage union
  of Nord-Vest, Centru and Sud-Muntenia is then invalid, so they are joined again with the overlay union after
  `GeometryFixer` (reported as info). Each region's area equals its counties' to the last digit; 159 KB GeoJSON, no
  tiles. It does not frame the country.
- **Catalog.** Level `nuts2` "Development region(s)" / "Regiune(i) de dezvoltare" with count forms.
- **Eurostat specs.** An indicator may fix extra dimensions (`filters`, the same dimensions for every indicator of a
  file) and accept negative values (`allowNegative`). 16 specs (371 indicators) at `[country, nuts2(, nuts3)]`.
- **App.** `utils/map-levels`: the two finest boundary levels stay the drill-down pair; coarser ones are "extra",
  mapped when a dataset has values there (default level: the pair's coarse one if the dataset has it, else the first
  extra level, else the fine one), never drilled into. Explore, God's Eye, the dashboard and Analytics use it.

## Consequences
+ County-level views look and behave as before; a region-only dataset maps by region without code naming Romania.
+ Region values come from Eurostat, never summed from counties in the pipeline.
− Adding the level rebuilds `entities.json` (8 new entities), `catalog.json` (level, datasets, texts) and the build
  report; the county and UAT boundary files keep their bytes, but their build-report input hashes change once.
− A future NUTS revision of Romania means editing the region list (the build stops with a clear error until then).
