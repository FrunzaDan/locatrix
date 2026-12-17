import { GeoEntity, GeoLevel } from '../../interfaces/geography';
import { subUnitFacts } from './sub-unit-facts';

const place = (id: string, level: GeoLevel, kind?: string): GeoEntity => ({
  id,
  countryCode: 'XX',
  name: id,
  level,
  parentId: 'XX',
  codes: [],
  ...(kind ? { kind } : {}),
});
const names: Record<string, string> = { nuts2: 'Region', nuts3: 'County', lau: 'Municipality' };
const levelName = (level: GeoLevel) => names[level] ?? level;

describe('subUnitFacts', () => {
  it('counts places by kind, the most common first, and names the rest "other"', () => {
    const children = [
      place('A', 'lau', 'commune'),
      place('B', 'lau', 'town'),
      place('C', 'lau', 'commune'),
      place('D', 'lau'),
    ];
    expect(subUnitFacts(children, levelName, 'other')).toEqual([
      '4 × Municipality: 2 commune, 1 town, 1 other',
    ]);
  });

  it('names no kind when none of the places has one (a region listing its counties)', () => {
    const children = [place('C1', 'nuts3'), place('C2', 'nuts3')];
    expect(subUnitFacts(children, levelName, 'other')).toEqual(['2 × County']);
  });

  it('counts each level on its own, the level with fewer places first', () => {
    const children = [place('C1', 'nuts3'), place('R1', 'nuts2'), place('C2', 'nuts3')];
    expect(subUnitFacts(children, levelName, 'other')).toEqual(['1 × Region', '2 × County']);
  });

  it('says nothing for a place with none inside', () => {
    expect(subUnitFacts([], levelName, 'other')).toEqual([]);
  });
});
