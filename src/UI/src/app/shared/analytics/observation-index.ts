import { ObservationsArtifact, SeriesPoint } from '../../interfaces/observations';
import { yearOf } from '../../core/data/observation-parts';

/**
 * In-memory index over one dataset's observations: indicator → geo → period → value, plus the source status flag of
 * the values that have one (ADR-0009 amendment).
 * Pure TypeScript (no Angular), so it can be unit-tested and reused by an API-backed data source later.
 */
export class ObservationIndex {
  private readonly data = new Map<string, Map<string, Map<string, number>>>();
  private readonly periodsByIndicator = new Map<string, string[]>();
  /** Flag codes keyed by `flagKey()`; only flagged values are stored. */
  private readonly flags = new Map<string, string>();

  /**
   * @param years The years the artifact holds when it is part of a dataset published per year (ADR-0009, 2026-12-03
   * amendment); absent when it holds all of them. A period of another year is "not loaded", not "no value".
   */
  constructor(
    readonly artifact: ObservationsArtifact,
    readonly years?: ReadonlySet<string>,
  ) {
    const periodSets = new Map<string, Set<string>>();
    for (const [indicator, geo, period, value, flag] of artifact.rows) {
      if (flag) {
        this.flags.set(flagKey(indicator, geo, period), flag);
      }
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

  /** Whether the index holds the period's year: when false, a missing value means "not loaded". */
  holds(period: string): boolean {
    return !this.years || this.years.has(yearOf(period));
  }

  value(indicatorId: string, geoId: string, period: string): number | undefined {
    return this.data.get(indicatorId)?.get(geoId)?.get(period);
  }

  /** The source status flag of one value (e.g. "p"), or undefined when it has none. */
  flag(indicatorId: string, geoId: string, period: string): string | undefined {
    return this.flags.get(flagKey(indicatorId, geoId, period));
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

function flagKey(indicator: string, geo: string, period: string): string {
  return `${indicator}\u0000${geo}\u0000${period}`;
}
