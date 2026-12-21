import type {
  ObservationRow,
  ObservationsArtifact,
  ObservationSeries,
  ObservationsFile,
  ObservationsYearFile,
  ObservationsYearPart,
} from '../../interfaces/observations';

/** One indicator's values in one period, as read from a file (`ObservationSeries` with its ids resolved). */
export interface TableSeries {
  readonly indicator: string;
  readonly period: string;
  /** Ascending indexes into the table's places, one per value; null when the values line up with all of them. */
  readonly at: Uint32Array | null;
  /** Null where a place has no value (never zero). */
  readonly values: readonly (number | null)[];
  /** Indexes into the table's flags: one for every value, a list lined up with the values, or null for none. */
  readonly flags: number | readonly (number | null)[] | null;
}

/**
 * The values of one observations file (ADR-0009, 2026-12-21 amendment). The file's own arrays are kept, so nothing is
 * built per value; `rows()` builds the values as rows for the callers that need them.
 */
export class ObservationTable {
  private indexOf?: ReadonlyMap<string, number>;

  constructor(
    /** Each place with a value, once; ascending in a published file. */
    readonly places: readonly string[],
    readonly flags: readonly string[],
    readonly series: readonly TableSeries[],
    /** How many values there are. */
    readonly count: number,
  ) {}

  /** The place's position in `places`, or undefined when the file has no value of it. */
  placeIndex(geoId: string): number | undefined {
    this.indexOf ??= new Map(this.places.map((id, i) => [id, i]));
    return this.indexOf.get(geoId);
  }

  /** The source's status code of a series' value at `position` (`positionOf`), or undefined. */
  flagAt(series: TableSeries, position: number): string | undefined {
    const flag = typeof series.flags === 'number' ? series.flags : series.flags?.[position];
    return flag === null || flag === undefined ? undefined : this.flags[flag];
  }

  /**
   * The values as rows by indicator, place and period, the order files of rows had. Each has a fifth cell, its flag or
   * null, when `flagged`.
   */
  rows(flagged: boolean): ObservationRow[] {
    const rows: ObservationRow[] = [];
    for (let from = 0, to = 0; from < this.series.length; from = to) {
      const indicator = this.series[from].indicator;
      while (to < this.series.length && this.series[to].indicator === indicator) {
        to++;
      }
      const next = new Uint32Array(to - from);
      this.places.forEach((geo, place) => {
        for (let s = from; s < to; s++) {
          const series = this.series[s];
          const position = series.at ? next[s - from] : place;
          if (series.at && series.at[position] !== place) {
            continue;
          }
          next[s - from]++;
          const value = series.values[position];
          if (value !== null) {
            rows.push(
              flagged
                ? [indicator, geo, series.period, value, this.flagAt(series, position) ?? null]
                : [indicator, geo, series.period, value],
            );
          }
        }
      });
    }
    return rows;
  }
}

/** Where a series holds a place's value, or -1 when it has none. */
export function positionOf(series: TableSeries, place: number): number {
  if (!series.at) {
    return series.values[place] === null ? -1 : place;
  }
  let low = 0;
  let high = series.at.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const found = series.at[middle];
    if (found === place) {
      return middle;
    }
    if (found < place) {
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return -1;
}

/** The tables of the artifacts made here, beside them: a copy with other rows (`{ ...artifact, rows }`) has none. */
const TABLES = new WeakMap<object, readonly ObservationTable[]>();

/** What an artifact holds, as tables: the ones it was read as, or one made from its rows. */
export function tablesOf(
  artifact: Pick<ObservationsArtifact, 'rows'>,
): readonly ObservationTable[] {
  return TABLES.get(artifact) ?? [tableOfRows(artifact.rows)];
}

/** How many values an artifact holds, without building its rows. */
export function countOf(artifact: Pick<ObservationsArtifact, 'rows'>): number {
  return TABLES.get(artifact)?.reduce((sum, t) => sum + t.count, 0) ?? artifact.rows.length;
}

/** `head` with the values of `tables`: its rows are built when first asked for. */
export function withTables<T extends object>(
  head: T,
  columns: ObservationsArtifact['columns'],
  tables: readonly ObservationTable[],
): T & Pick<ObservationsArtifact, 'columns' | 'rows'> {
  let rows: readonly ObservationRow[] | undefined;
  const artifact = {
    ...head,
    columns,
    get rows() {
      return (rows ??= tables.flatMap((t) => t.rows(columns.length === FLAGGED.length)));
    },
  };
  TABLES.set(artifact, tables);
  return artifact;
}

const UNFLAGGED = ['indicator', 'geo', 'period', 'value'] as const;
const FLAGGED = [...UNFLAGGED, 'flag'] as const;

/** A file of the contract before (ADR-0063): the values as rows. */
type RowsFile<T> = Omit<T, 'indicators' | 'places' | 'periods' | 'flags' | 'series'> &
  Pick<ObservationsArtifact, 'columns' | 'rows'>;

/** An observations file with values as published, whole or of one year, of this contract or the one before. */
export type PublishedValues =
  | ObservationsFile
  | ObservationsYearFile
  | RowsFile<ObservationsFile>
  | RowsFile<ObservationsYearFile>;

/**
 * The one decoder of published observations: a file of series as an artifact the app reads. A file of rows (the contract
 * before, read for one release) already is one. Whatever does not fit the layout throws, naming `path`: an index outside
 * its list, lists of different lengths, a series twice, ids out of order.
 */
export function readObservations<T extends ObservationsArtifact | ObservationsYearPart>(
  path: string,
  file: PublishedValues,
): T {
  if ('rows' in file) {
    const columns = file.columns.join();
    if (columns !== UNFLAGGED.join() && columns !== FLAGGED.join()) {
      throw unreadable(path, `unexpected columns ${columns}`);
    }
    return file as unknown as T;
  }
  const { indicators, places, periods, flags = [], series, ...head } = file;
  if (![indicators, places, periods, flags, series].every(Array.isArray)) {
    throw unreadable(path, 'neither series with their lists nor rows');
  }
  for (const ids of [indicators, places, periods, flags]) {
    const wrong = ids.findIndex((id, i) => i > 0 && ids[i - 1] >= id);
    if (wrong >= 0) {
      throw unreadable(path, `ids out of order or repeated at ${ids[wrong]}`);
    }
  }
  const seen = new Set<number>();
  let count = 0;
  const read = series.map((s): TableSeries => {
    if (!within(s.indicator, indicators.length) || !within(s.period, periods.length)) {
      throw unreadable(path, 'a series of an indicator or period outside its list');
    }
    const of = `${indicators[s.indicator]}, ${periods[s.period]}`;
    const key = s.indicator * periods.length + s.period;
    if (seen.has(key)) {
      throw unreadable(path, `two series of ${of}`);
    }
    seen.add(key);
    const problem = seriesProblem(s, places.length, flags.length);
    if (problem) {
      throw unreadable(path, `${of}: ${problem}`);
    }
    for (const value of s.values) {
      count += value === null ? 0 : 1;
    }
    return {
      indicator: indicators[s.indicator],
      period: periods[s.period],
      at: s.places ? positions(s.places) : null,
      values: s.values,
      flags: s.flags ?? null,
    };
  });
  const table = new ObservationTable(places, flags, read, count);
  return withTables(head, flags.length > 0 ? FLAGGED : UNFLAGGED, [table]) as unknown as T;
}

/** What is wrong with a series' lists, or null. */
function seriesProblem(s: ObservationSeries, places: number, flags: number): string | null {
  const { values } = s;
  if (values.length !== (s.places?.length ?? places)) {
    return 'not as many values as places';
  }
  if (!values.every((v) => v === null || typeof v === 'number')) {
    return 'a value that is not a number';
  }
  if (s.places) {
    let last = 0;
    for (const [i, gap] of s.places.entries()) {
      last += gap;
      if (!Number.isInteger(gap) || gap < (i === 0 ? 0 : 1) || last >= places) {
        return 'a place twice or outside the list';
      }
    }
  }
  if (typeof s.flags === 'number') {
    return within(s.flags, flags) ? null : 'a flag outside the list';
  }
  if (s.flags) {
    if (s.flags.length !== values.length) {
      return 'not as many flags as values';
    }
    if (!s.flags.every((f, i) => f === null || (within(f, flags) && values[i] !== null))) {
      return 'a flag outside the list or without a value';
    }
  }
  return s.places && values.includes(null) ? 'a place without a value' : null;
}

function positions(gaps: readonly number[]): Uint32Array {
  let place = 0;
  return Uint32Array.from(gaps, (gap) => (place += gap));
}

function within(index: number, length: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < length;
}

function unreadable(path: string, what: string): Error {
  return new Error(`${path}: observations unreadable: ${what}`);
}

/** The table of a list of rows, whose places keep the order they first come in; of a repeated row the last counts. */
function tableOfRows(rows: readonly ObservationRow[]): ObservationTable {
  const places = new Map<string, number>();
  const flags = new Map<string, number>();
  const cells = new Map<string, Map<string, Map<number, ObservationRow>>>();
  for (const row of rows) {
    const [indicator, geo, period, , flag] = row;
    const place = indexIn(places, geo);
    if (flag) {
      indexIn(flags, flag);
    }
    let byPeriod = cells.get(indicator);
    if (!byPeriod) {
      cells.set(indicator, (byPeriod = new Map()));
    }
    let byPlace = byPeriod.get(period);
    if (!byPlace) {
      byPeriod.set(period, (byPlace = new Map()));
    }
    byPlace.set(place, row);
  }
  let count = 0;
  const series: TableSeries[] = [];
  for (const [indicator, byPeriod] of cells) {
    for (const [period, byPlace] of [...byPeriod].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const at = Uint32Array.from(byPlace.keys()).sort();
      const own = Array.from(at, (place) => byPlace.get(place)!);
      count += own.length;
      series.push({
        indicator,
        period,
        at,
        values: own.map((row) => row[3]),
        flags: own.some((row) => row[4])
          ? own.map((row) => (row[4] ? flags.get(row[4])! : null))
          : null,
      });
    }
  }
  return new ObservationTable([...places.keys()], [...flags.keys()], series, count);
}

function indexIn(ids: Map<string, number>, id: string): number {
  let index = ids.get(id);
  if (index === undefined) {
    ids.set(id, (index = ids.size));
  }
  return index;
}
