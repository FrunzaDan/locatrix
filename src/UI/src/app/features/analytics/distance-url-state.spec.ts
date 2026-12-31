import { distanceParams, parseDistance } from './distance-url-state';

describe('Distance URL state (ADR-0146)', () => {
  it('round-trips every key', () => {
    const query = {
      diind: 'xx-people/people',
      diperiod: '2024',
      difrom: '2014',
      dishow: 'change',
      dicity: '1',
      ditowns: '1',
    };
    expect(distanceParams(parseDistance(query))).toEqual(query);
  });

  it('writes null for what is left out and for a switch that is not on', () => {
    const state = parseDistance({ diind: 'a/b', difrom: '', ditowns: 'yes' });
    expect(state).toEqual({
      indicator: 'a/b',
      period: null,
      from: null,
      show: null,
      city: null,
      towns: false,
    });
    expect(distanceParams(state)).toMatchObject({ difrom: null, dishow: null, ditowns: null });
  });
});
