import { Centre } from '../../../shared/map/place-centres';
import { IndicatorValues } from '../find-conditions';
import { FindCondition } from '../find-query';
import { distancesFrom, findNear, parseNear, writeNear } from './find-near';

const context = {
  offered: true,
  centre: (id: string) => (id === 'old' ? 'L1' : id.startsWith('L') ? id : null),
};

describe('the address of a distance condition', () => {
  it('round-trips a place and its kilometres', () => {
    expect(writeNear({ placeId: 'L1', km: 25 })).toBe('L1:25');
    expect(parseNear('L1:25', context)).toEqual({ near: { placeId: 'L1', km: 25 }, problems: [] });
    expect(parseNear('L1:7.26', context).near?.km).toBe(7.3);
    expect(parseNear('old:5', context).near?.placeId).toBe('L1');
  });

  it('is nothing for an address without one', () => {
    expect(parseNear(undefined, context)).toEqual({ near: null, problems: [] });
    expect(parseNear('', context)).toEqual({ near: null, problems: [] });
  });

  it('names what cannot be used', () => {
    for (const text of ['L1', 'L1:', 'L1:4', 'L1:101', 'L1:x', ':25', 'L1:25:3']) {
      expect(parseNear(text, context)).toEqual({ near: null, problems: [{ kind: 'near', text }] });
    }
    expect(parseNear('N1:25', context).problems).toEqual([{ kind: 'near-place', text: 'N1:25' }]);
    expect(parseNear('L1:25', { ...context, offered: false }).problems).toEqual([
      { kind: 'near-level', text: 'L1:25' },
    ]);
  });
});

describe('distancesFrom', () => {
  it('measures between the centres, and leaves out a place without one', () => {
    const centres = new Map<string, Centre>([
      ['L1', [24, 45]],
      ['L2', [24, 46]],
    ]);
    const km = distancesFrom([24, 45], [{ id: 'L1' }, { id: 'L2' }, { id: 'L3' }], centres);
    expect(km.get('L1')).toBeCloseTo(0, 6);
    // One degree of latitude.
    expect(km.get('L2')).toBeCloseTo(111.2, 1);
    expect(km.has('L3')).toBe(false);
  });
});

describe('findNear', () => {
  const places = ['C', 'near', 'nearToo', 'gap', 'far', 'lost', 'lostToo'].map((id) => ({ id }));
  const near = { placeId: 'C', km: 25 };
  const distances = new Map([
    ['C', 0],
    ['near', 25],
    ['nearToo', 3],
    ['gap', 10],
    ['far', 25.1],
  ]);
  const above0: FindCondition = { datasetId: 'd', indicatorId: 'i', op: 'gt', value: 0 };
  const data: IndicatorValues = {
    period: '2025',
    values: new Map([
      ['C', 9],
      ['near', 1],
      ['nearToo', 0],
      ['far', 9],
      ['lost', 9],
      ['lostToo', 0],
    ]),
    countryValue: undefined,
    valueOf: () => undefined,
  };

  it('tests only the places within the distance and never the centre', () => {
    const result = findNear(places, near, distances, [above0], [data]);
    expect(result.matches).toEqual(['near']);
    expect(result.within).toBe(3);
    expect(result.outcomes.get('far')).toBe(false);
    // A 0 fails; a missing value or a missing position leaves a place open.
    expect(result.outcomes.get('nearToo')).toBe(false);
    expect(result.outcomes.get('lostToo')).toBe(false);
    expect(result.unknown).toEqual(['gap', 'lost']);
    expect(result.outcomes.has('C')).toBe(false);
  });

  it('lists every place within the distance without other conditions', () => {
    const result = findNear(places, near, distances, [], []);
    expect(result.matches).toEqual(['near', 'nearToo', 'gap']);
    expect(result.unknown).toEqual(['lost', 'lostToo']);
  });
});
