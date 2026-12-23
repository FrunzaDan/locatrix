import { ObservationsArtifact, SeriesPoint } from '../../interfaces/observations';
import { yearOf } from '../../core/data/observation-parts';
import {
  ObservationTable,
  positionOf,
  tablesOf,
  TableSeries,
} from '../../core/data/observation-table';

/** One indicator's values in one period, in the file they came from. */
interface Block {
  readonly table: ObservationTable;
  readonly series: TableSeries;
}

/**
 * In-memory index over one dataset's observations: indicator → period → the values of its places, with the source status
 * flag of the values that have one (ADR-0009 amendment). It points into the arrays of the files it was read from
 * (`ObservationTable`), so making one costs a step per series, not per value.
 * Pure TypeScript (no Angular), so it can be unit-tested and reused by an API-backed data source later.
 */
export class ObservationIndex {
  /** Indicator → period → values; the periods in ascending order. */
  private readonly blocks = new Map<string, Map<string, Block>>();
  private readonly periodsByIndicator = new Map<string, string[]>();

  /**
   * @param years The years the artifact holds when it is part of a dataset published per year (ADR-0009, 2026-12-03
   * amendment); absent when it holds all of them. A period of another year is "not loaded", not "no value".
   */
  constructor(
    readonly artifact: ObservationsArtifact,
    readonly years?: ReadonlySet<string>,
  ) {
    for (const table of tablesOf(artifact)) {
      for (const series of table.series) {
        let byPeriod = this.blocks.get(series.indicator);
        if (!byPeriod) {
          byPeriod = new Map();
          this.blocks.set(series.indicator, byPeriod);
        }
        if (byPeriod.has(series.period)) {
          throw new Error(
            `${artifact.datasetId}: two files hold ${series.indicator} in ${series.period}`,
          );
        }
        byPeriod.set(series.period, { table, series });
      }
    }
    for (const [indicator, byPeriod] of this.blocks) {
      this.periodsByIndicator.set(indicator, [...byPeriod.keys()].sort());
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
    const block = this.blocks.get(indicatorId)?.get(period);
    return block && valueIn(block, geoId);
  }

  /** The source status flag of one value (e.g. "p"), or undefined when it has none. */
  flag(indicatorId: string, geoId: string, period: string): string | undefined {
    const block = this.blocks.get(indicatorId)?.get(period);
    const place = block?.table.placeIndex(geoId);
    if (!block || block.series.flags === null || place === undefined) {
      return undefined;
    }
    const position = positionOf(block.series, place);
    return position < 0 ? undefined : block.table.flagAt(block.series, position);
  }

  /** The status flags some value of an indicator carries in one period (none for most), without reading its places. */
  flagCodes(indicatorId: string, period: string): readonly string[] {
    const block = this.blocks.get(indicatorId)?.get(period);
    const flags = block?.series.flags ?? null;
    if (!block || flags === null) {
      return [];
    }
    const used = typeof flags === 'number' ? [flags] : [...new Set(flags)];
    return used.flatMap((f) => (f === null ? [] : [block.table.flags[f]]));
  }

  /** Time series of one entity, sorted by period. */
  series(indicatorId: string, geoId: string): SeriesPoint[] {
    const points: SeriesPoint[] = [];
    for (const period of this.periodsByIndicator.get(indicatorId) ?? []) {
      const value = this.value(indicatorId, geoId, period);
      if (value !== undefined) {
        points.push({ period, value });
      }
    }
    return points;
  }

  /** Values of all (or the given) entities for one period. */
  valuesAt(indicatorId: string, period: string, geoIds?: Iterable<string>): Map<string, number> {
    const result = new Map<string, number>();
    const block = this.blocks.get(indicatorId)?.get(period);
    if (!block) {
      return result;
    }
    if (geoIds) {
      for (const geo of geoIds) {
        const value = valueIn(block, geo);
        if (value !== undefined) {
          result.set(geo, value);
        }
      }
      return result;
    }
    const { table, series } = block;
    series.values.forEach((value, i) => {
      if (value !== null) {
        result.set(table.places[series.at ? series.at[i] : i], value);
      }
    });
    return result;
  }

  /** Sorted periods for which the indicator has at least one value (optionally only among given entities). */
  periods(indicatorId: string, geoIds?: ReadonlySet<string>): string[] {
    const all = this.periodsByIndicator.get(indicatorId) ?? [];
    if (!geoIds) {
      return all;
    }
    const byPeriod = this.blocks.get(indicatorId);
    return all.filter((p) => {
      const block = byPeriod!.get(p)!;
      return [...geoIds].some((g) => valueIn(block, g) !== undefined);
    });
  }

  latestPeriod(indicatorId: string, geoIds?: ReadonlySet<string>): string | undefined {
    return this.periods(indicatorId, geoIds).at(-1);
  }

  /** The entities with a value of the indicator, in the order of the files' places. */
  geoIds(indicatorId: string): string[] {
    const byTable = new Map<ObservationTable, Uint8Array>();
    for (const { table, series } of this.blocks.get(indicatorId)?.values() ?? []) {
      let has = byTable.get(table);
      if (!has) {
        byTable.set(table, (has = new Uint8Array(table.places.length)));
      }
      const { at, values } = series;
      for (let i = 0; i < values.length; i++) {
        if (values[i] !== null) {
          has[at ? at[i] : i] = 1;
        }
      }
    }
    const ids = new Set<string>();
    for (const [table, has] of byTable) {
      table.places.forEach((geo, i) => has[i] && ids.add(geo));
    }
    return [...ids];
  }
}

function valueIn({ table, series }: Block, geoId: string): number | undefined {
  const place = table.placeIndex(geoId);
  if (place === undefined) {
    return undefined;
  }
  const position = positionOf(series, place);
  return position < 0 ? undefined : (series.values[position] ?? undefined);
}
