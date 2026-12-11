import { DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { ItemsArtifact } from '../../interfaces/items';
import { PlaceArtifact } from '../../interfaces/place';
import { testDataset } from '../../testing/fake-data-source';
import {
  directionWords,
  placeRank,
  relatedPeriod,
  valueDetailsData,
  valueMaker,
  whichOnes,
} from './value-details';

const REF = { datasetId: 'xx-a', indicatorId: 'units' };

const indicator = (over: Partial<IndicatorDefinition> = {}): IndicatorDefinition => ({
  id: 'units',
  name: 'Units',
  unit: 'units',
  aggregation: 'sum',
  decimals: 0,
  derivedLevels: [],
  ...over,
});

describe('valueDetailsData', () => {
  it('details a finite value with a place and a period, and nothing else', () => {
    expect(valueDetailsData(REF, 'XX1', '2024', 3, 'p')).toEqual({
      ...REF,
      placeId: 'XX1',
      period: '2024',
      value: 3,
      flag: 'p',
    });
    expect(valueDetailsData(REF, 'XX1', '2024', 0)?.flag).toBeNull();
    expect(valueDetailsData(REF, 'XX1', '2024', null)).toBeNull();
    expect(valueDetailsData(REF, 'XX1', '2024', Number.NaN)).toBeNull();
    expect(valueDetailsData(REF, 'XX1', null, 3)).toBeNull();
    expect(valueDetailsData(REF, undefined, '2024', 3)).toBeNull();
  });
});

describe('valueMaker', () => {
  it('tells a formula, a sum of smaller areas and a published value apart', () => {
    expect(valueMaker(indicator({ formula: 'a ÷ b' }), 'nuts3')).toBe('formula');
    expect(valueMaker(indicator({ derivedLevels: ['nuts3'] }), 'nuts3')).toBe('sum');
    expect(valueMaker(indicator({ derivedLevels: ['nuts3'] }), 'lau')).toBe('source');
    expect(valueMaker(indicator(), undefined)).toBe('source');
  });
});

describe('whichOnes', () => {
  const register: DatasetInfo = testDataset({
    id: 'xx-register',
    indicators: [indicator({ id: 'listed', name: 'Listed units' })],
    items: {
      path: 'datasets/xx-register/items/',
      indicators: ['listed'],
      count: 5,
      parts: { listed: ['XX'] },
    },
  });
  const byId = (id: string) => (id === register.id ? register : undefined);
  const totalsOnly = testDataset({ id: 'xx-a' });

  it('prefers the dataset’s own records', () => {
    const own = testDataset({
      items: { path: 'p', indicators: ['units'], count: 1, parts: { units: ['XX'] } },
    });
    expect(whichOnes(own, indicator(), byId)).toEqual({ kind: 'own' });
  });

  it('names a related register that lists the same kind of thing', () => {
    const w = whichOnes(
      totalsOnly,
      indicator({ listing: { related: { dataset: 'xx-register', indicator: 'listed' } } }),
      byId,
    );
    expect(w?.kind).toBe('related');
    expect(w?.kind === 'related' && w.indicator.name).toBe('Listed units');
  });

  it('says totals only when the source lists nothing and no register does', () => {
    expect(whichOnes(totalsOnly, indicator({ listing: {} }), byId)).toEqual({ kind: 'totals' });
    // A related register that is not published (or no longer lists the indicator): totals only.
    expect(
      whichOnes(
        totalsOnly,
        indicator({ listing: { related: { dataset: 'xx-gone', indicator: 'listed' } } }),
        byId,
      ),
    ).toEqual({ kind: 'totals' });
  });

  it('has nothing to say for a value that is not a count', () => {
    expect(whichOnes(totalsOnly, indicator(), byId)).toBeNull();
  });
});

describe('relatedPeriod', () => {
  const file: Pick<ItemsArtifact, 'entries'> = {
    entries: [
      { indicator: 'listed', place: 'XX1', period: '2023', items: [{ name: 'A' }] },
      { indicator: 'listed', place: 'XX1', period: '2025', items: [{ name: 'B' }] },
      { indicator: 'listed', place: 'XX2', period: '2026', items: [{ name: 'C' }] },
      { indicator: 'other', place: 'XX1', period: '2027', items: [{ name: 'D' }] },
    ],
  };
  const places = new Set(['XX1']);

  it('keeps the value’s period when the register lists the place then', () => {
    expect(relatedPeriod(file, 'listed', places, '2023')).toBe('2023');
  });

  it('else takes the register’s latest period for the place', () => {
    expect(relatedPeriod(file, 'listed', places, '2024')).toBe('2025');
    expect(relatedPeriod(file, 'listed', new Set(['XX1', 'XX2']), '2024')).toBe('2026');
  });

  it('is null where the register lists nothing', () => {
    expect(relatedPeriod(file, 'listed', new Set(['XX3']), '2024')).toBeNull();
  });
});

describe('placeRank', () => {
  const file: Pick<PlaceArtifact, 'datasets'> = {
    datasets: [
      {
        id: 'xx-a',
        version: '20260101-00000000',
        periods: ['2023', '2024'],
        indicators: [
          {
            id: 'units',
            values: [2, 3],
            latest: { period: '2024', value: 3, rank: 4, of: 42, percentile: 92.7 },
          },
        ],
      },
    ],
  };

  it('gives the place file’s rank of its latest value', () => {
    expect(placeRank(file, { ...REF, period: '2024', value: 3 })).toEqual({
      rank: 4,
      of: 42,
      percentile: 92.7,
    });
  });

  it('gives no rank for another period, another value or no file', () => {
    expect(placeRank(file, { ...REF, period: '2023', value: 2 })).toBeNull();
    expect(placeRank(file, { ...REF, period: '2024', value: 5 })).toBeNull();
    expect(placeRank(null, { ...REF, period: '2024', value: 3 })).toBeNull();
  });
});

describe('directionWords', () => {
  it('says which side is better, or that neither is', () => {
    expect(directionWords('higher-is-better')).toBe('Higher is better.');
    expect(directionWords('lower-is-better')).toBe('Lower is better.');
    expect(directionWords(undefined)).toContain('Neither side is better');
  });
});
