import { GeoEntity } from '../../../interfaces/geography';
import { buildGrouping, buildWithin, GroupingInput } from './groups-grouping';

const place = (id: string, urban: boolean | undefined, parentId?: string): GeoEntity => ({
  id,
  countryCode: 'XX',
  level: 'lau',
  name: id,
  codes: [],
  urban,
  parentId,
});

const ENTITIES = new Map<string, GeoEntity>([
  ['A', place('A', true)],
  ['B', place('B', true)],
  ['C', place('C', false)],
  ['D', place('D', false)],
  ['E', place('E', undefined)],
]);

const input = (kind: GroupingInput['kind'], ids: string[]): GroupingInput => ({
  kind,
  values: new Map(ids.map((id, i) => [id, 10 + i])),
  entity: (id) => ENTITIES.get(id),
  name: (id) => id,
  parentLevel: null,
  population: new Map(),
  category: { option: undefined, index: undefined, period: null, placeIds: new Set() },
});

describe('buildGrouping', () => {
  it('splits urban and rural places, largest group first, and counts the unmarked ones', () => {
    const grouping = buildGrouping(input('urban', ['A', 'B', 'C', 'D', 'E', 'A']));
    expect(grouping?.rows.map((r) => [r.key, r.ids.length])).toEqual([
      ['urban', 2],
      ['rural', 2],
    ]);
    expect(grouping?.ungrouped).toBe(1);
    expect(grouping?.banding).toBeNull();
  });

  it('gives nothing without values', () => {
    expect(buildGrouping(input('urban', []))).toBeNull();
  });

  it('gives nothing by a category until its codes have loaded', () => {
    expect(buildGrouping(input('category', ['A', 'B']))).toBeNull();
  });
});

describe('buildWithin', () => {
  it('draws no table when no place has a population', () => {
    const grouping = buildGrouping(input('urban', ['A', 'B', 'C']))!;
    expect(buildWithin(grouping.rows, new Map(), new Map())).toBeNull();
  });
});
