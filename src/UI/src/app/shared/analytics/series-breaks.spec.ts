import type { DatasetInfo } from '../../interfaces/catalog';
import { ObservationRow } from '../../interfaces/observations';
import { valueFlag } from './flags';
import { ObservationIndex } from './observation-index';
import {
  besidesBreak,
  breaksBetween,
  breaksInSpan,
  changeBreak,
  flagsOfChange,
  isBetween,
  spanHeld,
  spanPeriods,
  startAfter,
  valuesBreak,
} from './series-breaks';

const dataset: Pick<DatasetInfo, 'id' | 'flags'> = {
  id: 'climate',
  flags: [
    { code: 'new_grid', label: 'break in series: another grid', count: 3, seriesBreak: true },
    { code: 'be', label: 'break in time series, estimated', count: 1, seriesBreak: true },
    { code: 'e', label: 'estimated', count: 1 },
    { code: 'p', label: 'provisional', count: 1 },
    { code: 's', label: 'a share of few people', count: 1, smallGroup: true },
  ],
};
const plain = { id: 'climate', flags: [{ code: 'p', label: 'provisional', count: 1 }] };

/** Frost days as published for 2021 to 2025, the break's flag on 2023 only; C has no value that year. */
const rows: ObservationRow[] = [
  ['frost', 'A', '2021', 125.9, null],
  ['frost', 'A', '2022', 114.07, null],
  ['frost', 'A', '2023', 93.74, 'new_grid'],
  ['frost', 'A', '2024', 87.27, null],
  ['frost', 'A', '2025', 91.85, 'p'],
  ['frost', 'B', '2022', 140.7, 's'],
  ['frost', 'B', '2023', 113.38, 'new_grid'],
  ['frost', 'B', '2025', 119.69, null],
  ['frost', 'C', '2022', 110.38, null],
  ['frost', 'C', '2025', 88.47, null],
  // A value of 2023 without the flag: not of the new method.
  ['frost', 'D', '2022', 90, null],
  ['frost', 'D', '2023', 91, 'p'],
  ['frost', 'D', '2025', 92, null],
];
const indexOf = (years: readonly string[]) =>
  new ObservationIndex(
    {
      datasetId: 'climate',
      version: 'v',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: rows.filter((r) => years.includes(r[2])),
    },
    new Set(years),
  );
const all = indexOf(['2021', '2022', '2023', '2024', '2025']);
const places = ['A', 'B', 'C', 'D'];
const span = (from: string, to: string) => breaksInSpan([all], dataset, 'frost', from, to, places);

describe('breaksBetween', () => {
  const point = (period: string, seriesBreak?: true) => ({ period, flag: { seriesBreak } });
  const series = [point('2022'), point('2023', true), point('2024'), { period: '2025' }];

  it('finds a break after the start, up to and including the end', () => {
    expect(breaksBetween(series, '2022', '2025').map((p) => p.period)).toEqual(['2023']);
    expect(breaksBetween(series, '2022', '2023').map((p) => p.period)).toEqual(['2023']);
  });

  it('counts no break on the start itself, nor after the end', () => {
    expect(breaksBetween(series, '2023', '2025')).toEqual([]);
    expect(breaksBetween(series, '2021', '2022')).toEqual([]);
  });

  it('counts a comparison backwards in time too', () => {
    expect(breaksBetween(series, '2025', '2022')).toHaveLength(1);
    expect(breaksBetween(series, '2025', '2023')).toEqual([]);
    expect(isBetween('2023', '2023', '2022')).toBe(true);
  });

  it('works for months and quarters', () => {
    expect(isBetween('2023-Q1', '2022-Q4', '2023-Q1')).toBe(true);
    expect(isBetween('2023-01', '2023-01', '2024-01')).toBe(false);
  });
});

describe('breaksInSpan', () => {
  it('finds the break inside the span for each place, whatever flags its ends carry', () => {
    const { breaks, of } = span('2022', '2025');
    expect(breaks.map((b) => [b.period, b.flag.code])).toEqual([['2023', 'new_grid']]);
    expect(of('A')?.period).toBe('2023');
    expect(of('B')?.flag.label).toBe('break in series: another grid');
  });

  it('counts the level’s break for a place without a value in that period, not for one measured as before', () => {
    const { of } = span('2022', '2025');
    expect(of('C')?.period).toBe('2023');
    expect(of('D')).toBeNull();
  });

  it('finds none within one method, before or after the break', () => {
    expect(span('2023', '2025').breaks).toEqual([]);
    expect(span('2023', '2025').of('A')).toBeNull();
    expect(span('2021', '2022').breaks).toEqual([]);
  });

  it('leaves provisional and small-group flags to their own rules', () => {
    expect(breaksInSpan([all], plain, 'frost', '2022', '2025', places).breaks).toEqual([]);
    expect(span('2024', '2025').breaks).toEqual([]);
  });

  it('reads the years from several indexes, and says when one is not loaded', () => {
    const parts = [indexOf(['2022', '2023', '2024']), indexOf(['2025'])];
    const periods = ['2025', '2024', '2023', '2022', '2021'];
    expect(breaksInSpan(parts, dataset, 'frost', '2022', '2025', places).of('A')?.period).toBe(
      '2023',
    );
    expect(spanHeld(parts, dataset, periods, '2022', '2025')).toBe(true);
    const ends = [indexOf(['2022']), indexOf(['2025'])];
    expect(spanHeld(ends, dataset, periods, '2022', '2025')).toBe(false);
    expect(spanHeld(ends, plain, periods, '2022', '2025')).toBe(true);
  });
});

describe('spanPeriods', () => {
  const periods = ['2025', '2024', '2023', '2022', '2021'];

  it('loads the periods between only for a dataset whose series may break', () => {
    expect(spanPeriods(dataset, periods, '2022', '2025')).toEqual(['2022', '2023', '2024', '2025']);
    expect(spanPeriods(plain, periods, '2022', '2025')).toEqual(['2022', '2025']);
    expect(spanPeriods(undefined, periods, '2022', '2025')).toEqual(['2022', '2025']);
  });
});

describe('flagsOfChange', () => {
  const flag = (code: string) => valueFlag(dataset, code);

  it('names a break between the ends with its period', () => {
    const crossed = span('2022', '2025').of('A');
    expect(
      flagsOfChange(
        dataset,
        { period: '2022', flag: null },
        { period: '2025', flag: flag('p') },
        crossed,
      ).map((f) => f.label),
    ).toEqual(['break in series: another grid, 2023', 'provisional, 2025']);
  });

  it('drops the break the start carries, and keeps what else its flag says', () => {
    const to = { period: '2025', flag: null };
    expect(flagsOfChange(dataset, { period: '2023', flag: flag('new_grid') }, to)).toEqual([]);
    expect(
      flagsOfChange(dataset, { period: '2023', flag: flag('be') }, to).map((f) => f.label),
    ).toEqual(['estimated, 2023']);
    expect(besidesBreak(dataset, flag('p'))?.code).toBe('p');
  });
});

describe('changeBreak', () => {
  it('names the year and what changed, and the earliest start that can be compared', () => {
    const { text, start } = changeBreak(span('2022', '2025').breaks, '2022', '2025');
    expect(start).toBe('2023');
    expect(text).toBe(
      'No change from 2022 to 2025 is given: the method changed in 2023, so values before and after ' +
        'cannot be compared. Note on the data: break in series: another grid. Choose 2023 or later as the start.',
    );
  });

  it('offers no start when the new method has only the period shown', () => {
    const { text, start } = changeBreak(span('2022', '2023').breaks, '2022', '2023');
    expect(start).toBeNull();
    expect(text).toContain('There is no earlier period with the new method yet.');
    expect(startAfter([{ period: '2014' }, { period: '2021' }], '2025')).toBe('2021');
    expect(startAfter([], '2025')).toBeNull();
  });
});

describe('valuesBreak', () => {
  it('says that the values of two periods cannot be compared, in either order', () => {
    const { breaks } = span('2022', '2025');
    const said = valuesBreak(breaks, '2022', '2025');
    expect(said).toEqual(valuesBreak(breaks, '2025', '2022'));
    expect(said.start).toBe('2023');
    expect(said.text).toBe(
      'The method changed in 2023, so the values of 2022 and 2025 cannot be compared, even where the colours ' +
        'are the same. Note on the data: break in series: another grid.',
    );
  });

  it('says when no earlier period has the new method', () => {
    const { text, start } = valuesBreak(span('2022', '2023').breaks, '2022', '2023');
    expect(start).toBeNull();
    expect(text).toContain('There is no earlier period with the new method yet.');
  });
});
