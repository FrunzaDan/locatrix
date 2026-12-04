import { defaultMapLevel, mapLevels, overviewLevels } from './map-levels';

describe('mapLevels', () => {
  it('takes the two finest levels as the drill-down pair and keeps the coarser ones above it', () => {
    const levels = mapLevels(['nuts2', 'nuts3', 'lau']);
    expect(levels).toEqual({ coarse: 'nuts3', fine: 'lau', extra: ['nuts2'] });
    expect(overviewLevels(levels)).toEqual(['nuts2', 'nuts3']);
  });

  it('keeps the pair as it was with two levels or fewer', () => {
    expect(mapLevels(['nuts3', 'lau'])).toEqual({ coarse: 'nuts3', fine: 'lau', extra: [] });
    expect(mapLevels(['nuts2'])).toEqual({ coarse: 'nuts2', fine: null, extra: [] });
    expect(mapLevels([])).toEqual({ coarse: null, fine: null, extra: [] });
  });
});

describe('defaultMapLevel', () => {
  const levels = mapLevels(['nuts2', 'nuts3', 'lau']);

  it('shows a dataset by the coarse level of the pair when it has it, even if it has a level above', () => {
    expect(defaultMapLevel(levels, ['country', 'nuts3', 'lau'])).toBe('nuts3');
    expect(defaultMapLevel(levels, ['country', 'nuts2', 'nuts3'])).toBe('nuts3');
  });

  it('shows a dataset published only above the pair by its own level, and one only below by the fine level', () => {
    expect(defaultMapLevel(levels, ['country', 'nuts2'])).toBe('nuts2');
    expect(defaultMapLevel(levels, ['lau'])).toBe('lau');
    expect(defaultMapLevel(levels, ['country'])).toBe('nuts3');
    expect(defaultMapLevel(levels, undefined)).toBe('nuts3');
  });
});
