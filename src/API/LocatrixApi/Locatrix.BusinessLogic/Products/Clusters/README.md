# Products/Clusters: are neighbouring places alike?

`ClustersStep` (ADR-0086, `--only clusters`): for each level with 30 or more places and published boundaries, which
places touch (`Contiguity.Queen`) and the global Moran's I (`MoransI`) of every indicator the links step tests. Writes
`clusters/<CC>/<level>.json`. No source of its own. Rules: `ai_docs/pipeline/clusters.md`.

Issues: `clusters.level`, `clusters.islands`, `clusters.unreadable`.

## Known source defects

- The published boundaries are simplified, so a pair of places that touch in the register may have a hairline gap and
  miss a neighbour.
