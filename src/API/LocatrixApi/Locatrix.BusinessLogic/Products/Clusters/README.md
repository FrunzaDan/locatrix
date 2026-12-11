# Products/Clusters: are neighbouring places alike?

`ClustersStep` (ADR-0086, `--only clusters`, Links phase, a dependent of every dataset and boundary level): for each
level with 30 or more places and published boundaries, which places touch (`Contiguity.Queen`: polygons that share at
least one point, STR-tree on envelopes, read from the published `geo/<CC>/boundaries-<level>.geojson`) and the global
Moran's I of every indicator the links step tests (`IndicatorPairs.NotTested` is null, latest period with 30 or more
places via `LatestValues.Read`; sensitive ones included). `MoransI` has row-standardised weights over places with a value
and a neighbour with a value, z under normality (Cliff and Ord) and a two-sided normal p. Writes
`clusters/<CC>/<level>.json`, only when its content changes. No source of its own. Rules: `ai_docs/clusters.md`.

Issues: `clusters.level` (info: counts, or why a level was not done), `clusters.islands` (info: places touching no
other place, with ids), `clusters.unreadable` (warning: a dataset or boundary file that could not be read).

## Known source defects

- The published boundaries are simplified, so a pair of places that touch in the register may have a hairline gap and
  miss a neighbour (a corner-only touch counts, so most gaps are closed). RO: 0 islands at nuts3 and lau.

Adding: a rule in `Contiguity` or `MoransI`, with a unit test reproducing the shared fixture
(`Locatrix.Tests/Fixtures/analytics/morans-fixture.json`).
