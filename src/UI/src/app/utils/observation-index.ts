import { ObservationsArtifact, SeriesPoint } from '../interfaces/observations';

/**
 * In-memory index over one dataset's observations: indicator → geo → period → value.
 * Pure TypeScript (no Angular), so it can be unit-tested and reused by an API-backed data source later.
 */
export class ObservationIndex {
  private readonly data = new Map<string, Map<string, Map<string, number>>>();
  private readonly periodsByIndicator = new Map<string, string[]>();

  constructor(readonly artifact: ObservationsArtifact) {
    const periodSets = new Map<string, Set<string>>();
    for (const [indicator, geo, period, value] of artifact.rows) {
      let byGeo = this.data.get(indicator);
      if (!byGeo) {
        byGeo = new Map();
        this.data.set(indicator, byGeo);
      }
      let byPeriod = byGeo.get(geo);
      if (!byPeriod) {
        byPeriod = new Map();
        byGeo.set(geo, byPeriod);
      }
      byPeriod.set(period, value);

      let periods = periodSets.get(indicator);
      if (!periods) {
        periods = new Set();
        periodSets.set(indicator, periods);
      }
      periods.add(period);
    }
    for (const [indicator, set] of periodSets) {
      this.periodsByIndicator.set(indicator, [...set].sort());
    }
  }

  get datasetId(): string {
    return this.artifact.datasetId;
  }

  value(indicatorId: string, geoId: string, period: string): number | undefined {
    return this.data.get(indicatorId)?.get(geoId)?.get(period);
  }

  /** Time series of one entity, sorted by period. */
  series(indicatorId: string, geoId: string): SeriesPoint[] {
    const byPeriod = this.data.get(indicatorId)?.get(geoId);
    if (!byPeriod) {
      return [];
    }
    return [...byPeriod.entries()]
      .map(([period, value]) => ({ period, value }))
      .sort((a, b) => a.period.localeCompare(b.period));
  }

  /** Values of all (or the given) entities for one period. */
  valuesAt(indicatorId: string, period: string, geoIds?: Iterable<string>): Map<string, number> {
    const result = new Map<string, number>();
    const byGeo = this.data.get(indicatorId);
    if (!byGeo) {
      return result;
    }
    const ids = geoIds ?? byGeo.keys();
    for (const geo of ids) {
      const value = byGeo.get(geo)?.get(period);
      if (value !== undefined) {
        result.set(geo, value);
      }
    }
    return result;
  }

  /** Sorted periods for which the indicator has at least one value (optionally only among given entities). */
  periods(indicatorId: string, geoIds?: ReadonlySet<string>): string[] {
    const all = this.periodsByIndicator.get(indicatorId) ?? [];
    if (!geoIds) {
      return all;
    }
    const byGeo = this.data.get(indicatorId);
    return all.filter((p) => [...geoIds].some((g) => byGeo?.get(g)?.has(p)));
  }

  latestPeriod(indicatorId: string, geoIds?: ReadonlySet<string>): string | undefined {
    return this.periods(indicatorId, geoIds).at(-1);
  }

  geoIds(indicatorId: string): string[] {
    return [...(this.data.get(indicatorId)?.keys() ?? [])];
  }
}
