import { GAPS_KEYS, gapsParams, parseGaps } from './gaps-url-state';

describe('Gaps URL state', () => {
  it('lists gtheme among the keys', () => {
    expect(GAPS_KEYS).toContain('gtheme');
  });

  it('round-trips the gallery theme with the other keys', () => {
    const state = parseGaps({ gapind: 'xx-gdp/gdp', gaplevel: 'nuts3', gtheme: 'economy' });
    expect(state.theme).toBe('economy');
    expect(gapsParams(state)).toMatchObject({ gapind: 'xx-gdp/gdp', gtheme: 'economy' });
  });

  it('writes null when no theme is chosen', () => {
    expect(parseGaps({}).theme).toBeNull();
    expect(gapsParams(parseGaps({ gtheme: '' })).gtheme).toBeNull();
  });
});
