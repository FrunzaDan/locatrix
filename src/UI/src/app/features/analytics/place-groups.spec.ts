import { GeoEntity } from '../../interfaces/geography';
import { readWithinGroups } from './correlation/correlation-reading';
import { ancestorAt, groupByAncestor, parentLevelOf } from './place-groups';

describe('place groups (wave 19)', () => {
  // The shape of the published `entities.json`: a county's parent is the country and its region is in `memberOf`.
  const country = { countryCode: 'XX', level: 'country' } as const;
  const region = { countryCode: 'XX', level: 'nuts2', parentId: 'XX' } as const;
  const county = { countryCode: 'XX', level: 'nuts3', parentId: 'XX' } as const;
  const town = { countryCode: 'XX', level: 'lau' } as const;
  const entities: GeoEntity[] = [
    { ...country, id: 'XX', name: 'Testland' },
    { ...region, id: 'XX1', name: 'North' },
    { ...county, id: 'XX11', name: 'Hills', memberOf: ['XX1'] },
    { ...county, id: 'XX12', name: 'Lakes', memberOf: ['XX1'] },
    { ...town, id: 'XX_1', name: 'A', parentId: 'XX11' },
    { ...town, id: 'XX_2', name: 'B', parentId: 'XX11' },
    { ...town, id: 'XX_3', name: 'C', parentId: 'XX12' },
    { ...town, id: 'XX_4', name: 'D' },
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

  it('groups the counties into their eight regions, and the municipalities still into counties', () => {
    // As many regions and counties per region as Romania has, two municipalities in each county.
    const perRegion = [6, 6, 6, 6, 7, 2, 5, 4];
    const land: GeoEntity[] = [{ ...country, id: 'XX', name: 'Testland' }];
    perRegion.forEach((n, i) => {
      land.push({ ...region, id: `XX${i}`, name: `Region ${i}` });
      for (let c = 1; c <= n; c++) {
        const id = `XX${i}${c}`;
        land.push(
          { ...county, id, name: `County ${id}`, memberOf: [`XX${i}`] },
          { ...town, id: `${id}_a`, name: 'A', parentId: id },
          { ...town, id: `${id}_b`, name: 'B', parentId: id },
        );
      }
    });
    const places = new Map(land.map((e) => [e.id, e]));
    const at = (id: string) => places.get(id);
    const ids = (level: string) => land.filter((e) => e.level === level).map((e) => e.id);
    const levels = ['country', 'nuts2', 'nuts3', 'lau'] as const;

    expect(parentLevelOf(ids('nuts3'), at, levels)).toBe('nuts2');
    const byRegion = groupByAncestor(ids('nuts3'), at, 'nuts2');
    expect([...byRegion.groups.values()].map((g) => g.length)).toEqual(perRegion);
    expect(byRegion.ungrouped).toEqual([]);
    // Correlation's check inside the larger places needs 8 in each: no region has them, so it says nothing of counties.
    const counties = ids('nuts3').map((id, i) => ({ id, name: id, x: i, y: 2 * i }));
    expect(readWithinGroups(counties, (id) => ancestorAt(id, at, 'nuts2'))).toBeNull();
    expect(readWithinGroups(counties, (id) => ancestorAt(id, at, 'nuts2'), 4)?.groups).toBe(7);

    expect(parentLevelOf(ids('lau'), at, levels)).toBe('nuts3');
    const byCounty = groupByAncestor(ids('lau'), at, 'nuts3');
    expect(byCounty.groups.size).toBe(42);
    expect(byCounty.ungrouped).toEqual([]);
  });

  it('stops at a circle in the geography', () => {
    const loop: Record<string, GeoEntity> = {
      A: { ...county, id: 'A', name: 'A', parentId: 'B' },
      B: { ...county, id: 'B', name: 'B', parentId: 'A' },
    };
    expect(ancestorAt('A', (id) => loop[id], 'nuts2')).toBeNull();
  });
});
