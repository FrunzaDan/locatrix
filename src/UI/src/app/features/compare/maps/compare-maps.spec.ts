import { GeoLevel } from '../../../interfaces/geography';
import { compareMapLevel, levelsInside, placeFrame } from './compare-maps';

describe('the maps of the Compare page', () => {
  const levels: GeoLevel[] = ['nuts2', 'nuts3', 'lau'];

  it('draws the level just below the places, else their own, else the first with values', () => {
    const inside = levelsInside('nuts3', levels);
    expect(inside).toEqual(['nuts3', 'lau']);
    expect(compareMapLevel(null, inside, ['nuts3', 'lau'])).toBe('lau');
    expect(compareMapLevel('nuts3', inside, ['nuts3', 'lau'])).toBe('nuts3');
    expect(compareMapLevel(null, inside, ['nuts3'])).toBe('nuts3');
    expect(compareMapLevel('lau', inside, ['nuts3'])).toBe('nuts3');
    expect(compareMapLevel(null, levelsInside('nuts2', levels), ['lau'])).toBe('lau');
    expect(compareMapLevel(null, inside, [])).toBeNull();
    expect(levelsInside('country', levels)).toEqual([]);
  });

  it('frames a place with room for its neighbours when it is drawn among them', () => {
    expect(placeFrame([10, 40, 20, 50], true)).toEqual([6, 36, 24, 54]);
    const [west] = placeFrame([10, 40, 20, 50], false);
    expect(west).toBeCloseTo(9.7);
    expect(placeFrame([-179, -84, 179, 84], true)).toEqual([-180, -85, 180, 85]);
  });
});
