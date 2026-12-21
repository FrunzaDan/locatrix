import { indexOutline } from '../analytics/dataset-outline';
import { ObservationIndex } from '../analytics/observation-index';
import {
  chooseMapLevel,
  defaultMapKey,
  defaultMapLevel,
  idsByLevel,
  levelsWithValues,
  mapLevels,
  overviewLevels,
} from './map-levels';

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

describe('defaultMapKey', () => {
  const levels = mapLevels(['nuts2', 'nuts3', 'lau']);
  const of = (key: string) => (key.startsWith('fine') ? (['lau'] as const) : (['nuts3'] as const));

  it('opens on the first indicator with a level above the finest, else on the first', () => {
    expect(defaultMapKey(['fine/a', 'coarse/b', 'coarse/c'], of, levels)).toBe('coarse/b');
    expect(defaultMapKey(['fine/a', 'fine/b'], of, levels)).toBe('fine/a');
    expect(defaultMapKey([], of, levels)).toBeNull();
  });
});

describe('chooseMapLevel', () => {
  const levels = mapLevels(['nuts2', 'nuts3', 'lau']);

  it('opens an indicator where it has values itself, not where its dataset has', () => {
    const dataset = ['country', 'nuts2', 'nuts3', 'lau'] as const;
    expect(chooseMapLevel(levels, null, dataset, ['nuts2'])).toEqual({
      level: 'nuts2',
      settled: true,
    });
    expect(chooseMapLevel(levels, null, dataset, ['lau']).level).toBe('lau');
    expect(chooseMapLevel(levels, null, dataset, ['nuts2', 'nuts3']).level).toBe('nuts3');
  });

  it('is not settled until those levels are known, unless the dataset leaves no choice', () => {
    expect(chooseMapLevel(levels, null, ['nuts2', 'nuts3'], undefined)).toEqual({
      level: 'nuts3',
      settled: false,
    });
    expect(chooseMapLevel(levels, null, ['lau'], undefined)).toEqual({
      level: 'lau',
      settled: true,
    });
    expect(chooseMapLevel(levels, null, undefined, undefined)).toEqual({
      level: 'nuts3',
      settled: true,
    });
  });

  it('falls back to the dataset’s levels when the indicator’s cannot be known', () => {
    expect(chooseMapLevel(levels, null, ['nuts2', 'nuts3'], [])).toEqual({
      level: 'nuts3',
      settled: true,
    });
  });

  it('keeps a level asked for that the dataset has, even an empty one, and at once', () => {
    expect(chooseMapLevel(levels, 'nuts3', ['nuts2', 'nuts3'], ['nuts2']).level).toBe('nuts3');
    expect(chooseMapLevel(levels, 'nuts3', ['nuts2', 'nuts3'], undefined).settled).toBe(true);
    expect(chooseMapLevel(levels, 'lau', ['nuts2', 'nuts3'], ['nuts2']).level).toBe('nuts2');
  });
});

describe('levelsWithValues', () => {
  it('lists the levels with a value of the indicator', () => {
    const outline = indexOutline(
      new ObservationIndex({
        datasetId: 'd',
        version: 'test',
        columns: ['indicator', 'geo', 'period', 'value'],
        rows: [
          ['a', 'R1', '2024', 1],
          ['b', 'C1', '2024', 2],
        ],
      }),
    );
    const place = (id: string, level: 'nuts2' | 'nuts3') => ({
      id,
      level,
      name: id,
      countryCode: 'XX',
    });
    const ids = idsByLevel([place('R1', 'nuts2'), place('C1', 'nuts3'), place('C2', 'nuts3')]);
    expect(levelsWithValues(outline, 'a', ['nuts2', 'nuts3', 'lau'], ids)).toEqual(['nuts2']);
    expect(levelsWithValues(outline, 'b', ['nuts2', 'nuts3', 'lau'], ids)).toEqual(['nuts3']);
  });
});
