import {
  ObservationsArtifact,
  ObservationSeries,
  ObservationsFile,
} from '../../interfaces/observations';
import { countOf, PublishedValues, readObservations, tablesOf } from './observation-table';

/** Six places: "all" has every one, "few" two of them (named by distance); flags none, one for all, and mixed. */
const FILE: ObservationsFile = {
  schemaVersion: 5,
  datasetId: 'x',
  version: 'v',
  attribution: 'Source: Test office',
  indicators: ['all', 'few', 'half'],
  places: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'],
  periods: ['2024', '2024-06', '2025-Q1'],
  flags: ['e', 'p'],
  series: [
    { indicator: 0, period: 0, values: [1, 0, -2.5, 1e-7, 123456789012.25, 0.1] },
    { indicator: 1, period: 0, places: [1, 3], values: [7, 8], flags: 1 },
    {
      indicator: 2,
      period: 1,
      values: [1, null, 0, null, null, 3],
      flags: [0, null, null, null, null, 1],
    },
    { indicator: 2, period: 2, places: [5], values: [4] },
  ],
};

const ROWS = [
  ['all', 'P1', '2024', 1, null],
  ['all', 'P2', '2024', 0, null],
  ['all', 'P3', '2024', -2.5, null],
  ['all', 'P4', '2024', 1e-7, null],
  ['all', 'P5', '2024', 123456789012.25, null],
  ['all', 'P6', '2024', 0.1, null],
  ['few', 'P2', '2024', 7, 'p'],
  ['few', 'P5', '2024', 8, 'p'],
  ['half', 'P1', '2024-06', 1, 'e'],
  ['half', 'P3', '2024-06', 0, null],
  ['half', 'P6', '2024-06', 3, 'p'],
  ['half', 'P6', '2025-Q1', 4, null],
];

const read = (file: PublishedValues) => readObservations<ObservationsArtifact>('x.json', file);

describe('observation table', () => {
  it('reads every value and flag, as rows by indicator, place and period', () => {
    const artifact = read(FILE);
    expect(artifact.columns).toEqual(['indicator', 'geo', 'period', 'value', 'flag']);
    expect(artifact.rows).toEqual(ROWS);
    expect(artifact.rows).toBe(artifact.rows);
    expect(countOf(artifact)).toBe(12);
    expect(Object.keys(artifact)).toEqual([
      'schemaVersion',
      'datasetId',
      'version',
      'attribution',
      'columns',
      'rows',
    ]);
  });

  it('gives four columns when no value has a flag', () => {
    const artifact = read({ ...FILE, flags: undefined, series: FILE.series.slice(0, 1) });
    expect(artifact.columns).toEqual(['indicator', 'geo', 'period', 'value']);
    expect(artifact.rows[1]).toEqual(['all', 'P2', '2024', 0]);
  });

  it('reads the rows of the contract before as they are, and tables from them', () => {
    const columns = ['indicator', 'geo', 'period', 'value', 'flag'] as const;
    const before = read({ datasetId: 'x', version: 'v', columns, rows: ROWS as never });
    expect(before.rows).toEqual(ROWS);
    const [table] = tablesOf(before);
    expect(table.count).toBe(12);
    expect(table.rows(true)).toEqual(ROWS);
    expect(() =>
      read({ datasetId: 'x', version: 'v', columns: ['geo'] as never, rows: [] }),
    ).toThrowError(/x\.json.*unexpected columns geo/);
  });

  it('forgets the tables of a copy with other rows', () => {
    const artifact = read(FILE);
    const copy = { ...artifact, rows: artifact.rows.slice(0, 2) };
    expect(countOf(copy)).toBe(2);
    expect(tablesOf(copy)[0].count).toBe(2);
  });

  it.each<[string, ObservationSeries[]]>([
    ['outside its list', [{ indicator: 3, period: 0, values: [] }]],
    ['outside its list', [{ indicator: 0, period: -1, values: [] }]],
    ['not as many values as places', [{ indicator: 0, period: 0, values: [1, 2] }]],
    ['not as many values as places', [{ indicator: 0, period: 0, places: [0, 1], values: [1] }]],
    ['a place twice or outside', [{ indicator: 0, period: 0, places: [5, 1], values: [1, 2] }]],
    ['a place twice or outside', [{ indicator: 0, period: 0, places: [1, 0], values: [1, 2] }]],
    ['a place without a value', [{ indicator: 0, period: 0, places: [1], values: [null] }]],
    ['a flag outside', [{ indicator: 0, period: 0, places: [1], values: [1], flags: 2 }]],
    ['a flag outside', [{ indicator: 0, period: 0, places: [1], values: [1], flags: [2] }]],
    ['not as many flags', [{ indicator: 0, period: 0, places: [1], values: [1], flags: [] }]],
    [
      'or without a value',
      [{ indicator: 0, period: 0, values: [1, null, 3, 4, 5, 6], flags: [0, 0, 0, 0, 0, 0] }],
    ],
    ['not a number', [{ indicator: 0, period: 0, places: [1], values: ['1' as never] }]],
    ['two series', [FILE.series[0], FILE.series[0]]],
  ])('refuses a file with %s', (problem, series) => {
    expect(() => read({ ...FILE, series })).toThrowError(new RegExp(`x\\.json.*${problem}`));
  });

  it('refuses lists out of order and a file with no values', () => {
    expect(() => read({ ...FILE, periods: ['2025', '2024', '2026'] })).toThrowError(/out of order/);
    expect(() => read({ datasetId: 'x' } as never)).toThrowError(/neither series/);
  });
});
