import { flaggedCatalog, seriesBreakCatalog } from '../../testing/flagged-data';
import { testDataset } from '../../testing/fake-data-source';
import {
  changeFlags,
  explainedTogether,
  flaggedSeries,
  flagLegend,
  flagLookup,
  flagTitle,
  seriesBreaks,
  valueFlag,
  withFlag,
} from './flags';
import { ObservationIndex } from './observation-index';

const dataset = flaggedCatalog().datasets[0];
const option = { dataset, indicator: dataset.indicators[0] };

describe('value flags', () => {
  it('names a flag in the words the catalog gives it', () => {
    expect(valueFlag(dataset, 'p')).toEqual({
      code: 'p',
      label: 'provisional',
      described: true,
      explained: { datasetId: dataset.id, code: 'p' },
    });
    expect(valueFlag(dataset, null)).toBeNull();
    expect(valueFlag(dataset, '')).toBeNull();
  });

  it('keeps a code the source did not describe, saying so', () => {
    const flag = valueFlag(dataset, 'x')!;
    expect(flag).toMatchObject({ code: 'x', label: 'flag “x”', described: false });
    expect(flagTitle(flag)).toBe('Source flag “x”, not described by the source');
    expect(valueFlag(testDataset(), 'p')?.described).toBe(false); // a catalog without flags
  });

  it('knows where flags shown as one are explained: together only in one dataset', () => {
    const [p, e] = [valueFlag(dataset, 'p')!, valueFlag(dataset, 'e')!];
    const other = { ...e, explained: { datasetId: 'xx-other', code: 'e' } };
    expect(explainedTogether([p, p])).toEqual({
      explained: { datasetId: dataset.id, code: 'p' },
    });
    expect(explainedTogether([p, e])).toEqual({ explained: { datasetId: dataset.id } });
    expect(explainedTogether([p, other])).toEqual({});
    expect(explainedTogether([p, valueFlag(dataset, 'q')!])).toEqual({}); // no page lists "q"
  });

  it('writes the flag after the value and explains each code once', () => {
    expect(withFlag('100 people', valueFlag(dataset, 'p'))).toBe('100 people (provisional)');
    expect(withFlag('100 people', null)).toBe('100 people');
    expect(flagTitle(valueFlag(dataset, 'e')!)).toBe('Source flag “e”: estimated');
    const flags = ['p', 'e', null, 'p', 'x'].map((c) => valueFlag(dataset, c));
    expect(flagLegend(flags)).toBe(
      'e = estimated; p = provisional; x = not described by the source',
    );
    expect(flagLegend([null, undefined])).toBeNull();
  });

  it('keeps one legend entry per code and period for the flags of a change', () => {
    const p = valueFlag(dataset, 'p')!;
    const rows = [
      changeFlags({ period: '2020', flag: p }, { period: '2024', flag: null }),
      changeFlags({ period: '2020', flag: null }, { period: '2024', flag: p }),
    ].flat();
    expect(flagLegend(rows)).toBe('p = provisional, 2020; p = provisional, 2024');
  });

  it('names the period of each flag on a change, once when both ends share a code', () => {
    const p = valueFlag(dataset, 'p');
    const e = valueFlag(dataset, 'e');
    expect(changeFlags({ period: '2014', flag: null }, { period: '2024', flag: null })).toEqual([]);
    expect(changeFlags({ period: '2014', flag: null }, { period: '2024', flag: p })).toEqual([
      { ...p, label: 'provisional, 2024' },
    ]);
    expect(
      changeFlags({ period: '2014', flag: e }, { period: '2024', flag: p }).map((f) => f.label),
    ).toEqual(['estimated, 2014', 'provisional, 2024']);
    expect(changeFlags({ period: '2023', flag: p }, { period: '2024', flag: p })).toEqual([
      { ...p, label: 'provisional, 2023 and 2024' },
    ]);
  });

  it('indexes the flag column and still reads four-column artifacts', () => {
    const flagged = new ObservationIndex({
      datasetId: dataset.id,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: [
        ['population', 'XX1', '2024', 100, 'p'],
        ['population', 'XX2', '2024', 200, null],
      ],
    });
    expect(flagged.flag('population', 'XX1', '2024')).toBe('p');
    expect(flagged.flag('population', 'XX2', '2024')).toBeUndefined();
    expect(flagged.value('population', 'XX1', '2024')).toBe(100);

    const older = new ObservationIndex({
      datasetId: dataset.id,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: [['population', 'XX1', '2024', 100]],
    });
    expect(older.flag('population', 'XX1', '2024')).toBeUndefined();
    expect(older.value('population', 'XX1', '2024')).toBe(100);
  });

  it('looks up the flag of each place for a map tooltip, only for the matching dataset', () => {
    const index = new ObservationIndex({
      datasetId: dataset.id,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: [['population', 'XX1', '2024', 100, 'p']],
    });
    expect(flagLookup(index, option, '2024')('XX1')).toBe('provisional');
    expect(flagLookup(index, option, '2024')('XX2')).toBeNull();
    expect(flagLookup(index, option, '2023')('XX1')).toBeNull();
    const other = { ...option, dataset: testDataset({ id: 'other' }) };
    expect(flagLookup(index, other, '2024')('XX1')).toBeNull();
    expect(flagLookup(undefined, option, '2024')('XX1')).toBeNull();
  });

  it('carries the catalog’s series-break mark and finds the breaks of shown series', () => {
    const breaking = seriesBreakCatalog().datasets[0];
    const b = valueFlag(breaking, 'b')!;
    expect(b).toEqual({
      code: 'b',
      label: 'break in time series',
      described: true,
      seriesBreak: true,
      explained: { datasetId: breaking.id, code: 'b' },
    });
    expect(valueFlag(breaking, 'p')?.seriesBreak).toBeUndefined();
    const index = new ObservationIndex({
      datasetId: breaking.id,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: [
        ['population', 'XX1', '2024', 100, 'p'],
        ['population', 'XX1', '2023', 95, 'b'],
        ['population', 'XX2', '2023', 190, 'b'],
        ['population', 'XX2', '2022', 180, null],
      ],
    });
    const north = flaggedSeries(index, breaking, 'population', 'XX1');
    expect(north).toEqual([
      { period: '2023', value: 95, flag: b },
      { period: '2024', value: 100, flag: valueFlag(breaking, 'p') },
    ]);
    const south = flaggedSeries(index, breaking, 'population', 'XX2');
    expect(south[0].flag).toBeNull();
    // One break per period and code, however many series carry it.
    expect(seriesBreaks([{ points: north }, { points: south }])).toEqual([
      { period: '2023', flag: b },
    ]);
    expect(seriesBreaks([{ points: flaggedSeries(index, dataset, 'population', 'XX1') }])).toEqual(
      [],
    );
  });
});
