/**
 * Clusters, `clusters/<CC>/<level>.json` (ADR-0086): which places of a level touch which (queen contiguity, by index into
 * the sorted ids) and the global Moran's I of every tested indicator, found by the build. The web app computes local
 * clusters from the same neighbours. Findings about places, never causes. The types are the generated contract (ADR-0033).
 */
export type { ClusterIndicator, ClustersArtifact } from './generated/artifacts';
