# Clusters: are neighbouring places alike? (ADR-0086)

## What it is

Pipeline step `clusters` (Links phase): per level with ≥ 30 places and published boundaries (RO: nuts3, lau), which
places touch (queen contiguity) and the global Moran's I of every indicator the links step would test, in
`clusters/<CC>/<level>.json`. Web tab: [web-clusters](web-clusters.md). Places, never people; no verdict.

## Key files / paths

- `Products/Clusters/`: `ClustersStep`, `Contiguity`, `MoransI`, `ClustersModule` (Uses Products/Links, Products/Places).
  Contract `Locatrix.Domain/Build/Clusters.cs`. Fixture `Locatrix.Tests/Fixtures/analytics/morans-fixture.json` =
  `src/UI/src/app/testing/analytics-fixtures.ts` (C# and browser agree to 1e-9).

## How it works

- Neighbours: the published simplified `geo/<CC>/boundaries-<level>.geojson` (`PlaceNeighbours.ReadPolygons`), STRtree +
  touch/intersect; ids sorted ordinally, neighbour indexes ascending; islands kept empty and counted.
- Indicators: `IndicatorPairs.NotTested` is null, latest period with ≥ 30 places (`LatestValues.Read`), sensitive
  included; N ≥ 30 counted places.
- Moran's I: row-standardised weights over places with a value and ≥ 1 neighbour with a value; E[I] = −1/(N−1); variance
  under normality; z; p = erfc(|z|/√2). Rounded I 4, z 2, p 4; sorted by z descending, then ids.
- Issues `clusters.level`, `clusters.islands`, `clusters.unreadable`. Writes only when content changes.
- Size (2026-12-11): nuts3 110 kB, lau 216 kB (≈ 55 kB gzip); 0 islands; step ≈ 8 s.

## Gotchas

- Simplified boundaries can miss a neighbour across a hairline gap (80 sampled UATs: none missed, 4 corner-only added).
