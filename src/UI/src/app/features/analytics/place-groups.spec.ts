import { GeoEntity } from '../../interfaces/geography';
import { ancestorAt, groupByAncestor, parentLevelOf } from './place-groups';

describe('place groups (wave 19)', () => {
  const entities: GeoEntity[] = [
    { id: 'XX', countryCode: 'XX', name: 'Testland', level: 'country', codes: [] },
    { id: 'XX1', countryCode: 'XX', name: 'North', level: 'nuts2', parentId: 'XX', codes: [] },
    { id: 'XX11', countryCode: 'XX', name: 'Hills', level: 'nuts3', parentId: 'XX1', codes: [] },
    { id: 'XX12', countryCode: 'XX', name: 'Lakes', level: 'nuts3', parentId: 'XX1', codes: [] },
    { id: 'XX_1', countryCode: 'XX', name: 'A', level: 'lau', parentId: 'XX11', codes: [] },
    { id: 'XX_2', countryCode: 'XX', name: 'B', level: 'lau', parentId: 'XX11', codes: [] },
    { id: 'XX_3', countryCode: 'XX', name: 'C', level: 'lau', parentId: 'XX12', codes: [] },
    { id: 'XX_4', countryCode: 'XX', name: 'D', level: 'lau', codes: [] },
  ];
  const byId = new Map(entities.map((e) => [e.id, e]));
  const entity = (id: string) => byId.get(id);

  it('groups places by their ancestor at a level and lists the rest', () => {
    const { groups, ungrouped } = groupByAncestor(
      ['XX_1', 'XX_3', 'XX_2', 'XX_4', 'nope'],
      entity,
      'nuts3',
    );
    expect([...groups.entries()]).toEqual([
      ['XX11', ['XX_1', 'XX_2']],
      ['XX12', ['XX_3']],
    ]);
    expect(ungrouped).toEqual(['XX_4', 'nope']);
    expect(groupByAncestor(['XX_1', 'XX_3'], entity, 'nuts2').groups.get('XX1')).toEqual([
      'XX_1',
      'XX_3',
    ]);
  });

  it('finds an ancestor, the place itself at its own level', () => {
    expect(ancestorAt('XX_1', entity, 'country')).toBe('XX');
    expect(ancestorAt('XX11', entity, 'nuts3')).toBe('XX11');
    expect(ancestorAt('XX_4', entity, 'nuts3')).toBeNull();
  });

  it('names the parent level most places share, never the country', () => {
    expect(
      parentLevelOf(['XX_1', 'XX_2', 'XX_3', 'XX_4'], entity, ['country', 'nuts2', 'nuts3', 'lau']),
    ).toBe('nuts3');
    expect(parentLevelOf(['XX11', 'XX12'], entity, ['country', 'nuts2', 'nuts3', 'lau'])).toBe(
      'nuts2',
    );
    expect(parentLevelOf(['XX1'], entity, ['country', 'nuts2'])).toBeNull();
  });
});
