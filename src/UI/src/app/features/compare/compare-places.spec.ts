import { GeoEntity, GeoLevel } from '../../interfaces/geography';
import { CompareLookup, placeIds, readPlaces, withoutPlace, withPlace } from './compare-places';

const place = (id: string, level: GeoLevel = 'lau', name = id): GeoEntity => ({
  id,
  countryCode: 'XX',
  level,
  name,
});

const PLACES = new Map<string, GeoEntity>([
  ['A', place('A')],
  ['B', place('B')],
  ['C', place('C')],
  ['D', place('D')],
  ['R', place('R', 'nuts3', 'Region')],
  ['XX', place('XX', 'country', 'Testland')],
]);

const lookup: CompareLookup = {
  entity: (id) => PLACES.get(id === 'OLD' ? 'B' : id),
  comparable: (p) => p.level !== 'country',
  levelName: (l) => l,
  name: (id) => PLACES.get(id)?.name ?? id,
};

describe('compare places', () => {
  it('splits the address value', () => {
    expect(placeIds(' A, ,B ,')).toEqual(['A', 'B']);
    expect(placeIds(undefined)).toEqual([]);
  });

  it('keeps known places of the first one’s level, each once, current ids', () => {
    const s = readPlaces('A,OLD,A', lookup);
    expect(s.places.map((p) => p.id)).toEqual(['A', 'B']);
    expect(s.notices).toEqual([]);
    expect(s.query).toBe('A,B');
  });

  it('leaves out unknown ids, the country, another level and a fourth place, each with a notice', () => {
    const s = readPlaces('A,nope,XX,R,B,C,D', lookup);
    expect(s.places.map((p) => p.id)).toEqual(['A', 'B', 'C']);
    expect(s.notices).toHaveLength(4);
    expect(s.notices[0]).toContain('nope');
    expect(s.notices[1]).toContain('Testland');
    expect(s.notices[2]).toContain('Region is a nuts3, not a lau');
    expect(s.notices[3]).toContain('D was left out');
  });

  it('writes nothing when no place is left', () => {
    expect(readPlaces('nope', lookup).query).toBeNull();
    expect(readPlaces('', lookup)).toEqual({ places: [], notices: [], query: null });
  });

  it('adds and removes places in the address', () => {
    expect(withPlace(['A'], 'B')).toBe('A,B');
    expect(withPlace(['A', 'B'], 'A')).toBe('A,B');
    expect(withPlace(['A', 'B', 'C'], 'D')).toBe('A,B,C');
    expect(withoutPlace(['A', 'B'], 'A')).toBe('B');
    expect(withoutPlace(['A'], 'A')).toBeNull();
  });
});
