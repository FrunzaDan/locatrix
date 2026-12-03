import { flaggedCatalog } from '../testing/flagged-data';
import { testDataset } from '../testing/fake-data-source';
import { flagLegend, flagLookup, flagTitle, valueFlag, withFlag } from './flags';
import { ObservationIndex } from './observation-index';

const dataset = flaggedCatalog().datasets[0];
const option = { dataset, indicator: dataset.indicators[0] };

describe('value flags', () => {
  it('names a flag in the words the catalog gives it', () => {
    expect(valueFlag(dataset, 'p')).toEqual({ code: 'p', label: 'provisional', described: true });
    expect(valueFlag(dataset, null)).toBeNull();
    expect(valueFlag(dataset, '')).toBeNull();
  });

  it('keeps a code the source did not describe, saying so', () => {
    const flag = valueFlag(dataset, 'x')!;
    expect(flag).toEqual({ code: 'x', label: 'flag “x”', described: false });
    expect(flagTitle(flag)).toBe('Source flag “x”, not described by the source');
    expect(valueFlag(testDataset(), 'p')?.described).toBe(false); // a catalog without flags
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
});
