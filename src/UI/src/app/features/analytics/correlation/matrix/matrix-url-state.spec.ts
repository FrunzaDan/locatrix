import { matrixParams, parseMatrix } from './matrix-url-state';

describe('matrix URL state', () => {
  it('reads the keys and writes them back', () => {
    const state = parseMatrix({
      cview: 'matrix',
      mcat: 'a, b,a',
      mind: 'x/y,z/w',
      mlevel: 'lau',
      mperiod: '2021',
    });
    expect(state).toEqual({
      active: true,
      categories: ['a', 'b'],
      indicators: ['x/y', 'z/w'],
      level: 'lau',
      period: '2021',
    });
    expect(matrixParams(state)).toEqual({
      cview: 'matrix',
      mcat: 'a,b',
      mind: 'x/y,z/w',
      mlevel: 'lau',
      mperiod: '2021',
    });
  });

  it('is off and empty without keys, and ignores a year that is not four digits', () => {
    const state = parseMatrix({ mperiod: 'soon' });
    expect(state).toEqual({
      active: false,
      categories: null,
      indicators: null,
      level: null,
      period: null,
    });
    expect(Object.values(matrixParams(state)).every((v) => v === null)).toBe(true);
  });
});
