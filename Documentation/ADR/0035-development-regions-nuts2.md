# ADR-0035: Development regions (NUTS 2) as a third boundary level, dissolved from the counties

**Status:** Accepted (2026-12-04)

## Context
Romania's 8 development regions (Law 315/2004) are NUTS 2 units RO11–RO42 (NUTS 2024, Reg. (EU) 2023/674; unchanged
in Reg. (EU) 2026/195). Many Eurostat tables stop at NUTS 2. NUTS codes nest by prefix (checked against GISCO
`NUTS_AT_2024.csv`, 2026-12-04). HDX adm1 polygons (would not meet county edges) and GISCO NUTS 2 (non-commercial,
ADR-0004) were rejected; NUTS 1 skipped.

## Decision
- **Entities**: the 8 regions derived from the counties' NUTS codes (`DevelopmentRegions`); an unknown county or empty
  region is `source.schema_changed` and publishes no regions. Counties keep parent `RO`.
- **Boundaries**: `boundaries-nuts2` unions the simplified county coverage (`CoverageUnion`); no new file or licence.
  Four HDX county rings touch themselves, so three regions are re-joined after `GeometryFixer` (info).
- **Eurostat specs**: per-indicator `filters` and `allowNegative`.
- **App**: the two finest levels are the drill-down pair; coarser levels are mapped when a dataset has values there.

## Consequences
+ County views unchanged; region values come from Eurostat, never summed from counties.
− A NUTS revision means editing the region list (the build stops until then).
