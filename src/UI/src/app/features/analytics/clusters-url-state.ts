/**
 * URL state of the Analytics "Clusters" tab (ADR-0086; phase 0 laid the keys, agent B owns this file and may refine the
 * parsing, never the keys: the page binds them as inputs): are neighbouring places alike on one indicator?
 * `?tab=clusters&clind=<dataset>/<indicator>&cllevel=<level id>&clperiod=<period>`
 * `&clp=0.05|0.01` (the local clusters' significance; absent: 0.05).
 */
export interface ClustersQuery {
  readonly clind?: string;
  readonly cllevel?: string;
  readonly clperiod?: string;
  readonly clp?: string;
}

export interface ClustersUrlState {
  readonly indicator: string | null;
  readonly level: string | null;
  readonly period: string | null;
  /** `0.05` or `0.01`; null: the default. */
  readonly significance: string | null;
}

export const CLUSTERS_KEYS = [
  'clind',
  'cllevel',
  'clperiod',
  'clp',
] as const satisfies readonly (keyof ClustersQuery)[];

export function parseClusters(query: ClustersQuery): ClustersUrlState {
  return {
    indicator: query.clind || null,
    level: query.cllevel || null,
    period: query.clperiod || null,
    significance: query.clp || null,
  };
}

export function clustersParams(
  state: ClustersUrlState,
): Record<keyof ClustersQuery, string | null> {
  return {
    clind: state.indicator,
    cllevel: state.level,
    clperiod: state.period,
    clp: state.significance,
  };
}
