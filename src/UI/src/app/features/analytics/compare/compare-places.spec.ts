import { GeoEntity } from '../../../interfaces/geography';
import { parentNameOf } from '../../../shared/hover-card/parent-name';
import { entityOptions } from './compare-places';

describe('entityOptions', () => {
  const entities = [
    { id: 'X', level: 'country', name: 'Testland' },
    { id: 'N', level: 'nuts3', name: 'North', parentId: 'X' },
    { id: 'n1', level: 'lau', name: 'Oak', parentId: 'N' },
  ] as unknown as GeoEntity[];

  it('labels a place with its parent, but not with the country, coarse levels first', () => {
    const options = entityOptions({
      levels: ['country', 'nuts3', 'lau'],
      levelOrder: ['country', 'nuts3', 'lau'],
      entities,
      parentName: parentNameOf({ entity: (id) => entities.find((e) => e.id === id) }),
      byName: (a, b) => a.localeCompare(b),
    });
    expect(options.map((o) => o.label)).toEqual(['Testland', 'North', 'Oak, North']);
  });
});
