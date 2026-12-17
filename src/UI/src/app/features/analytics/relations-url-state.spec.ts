import { parseRelations, relationsParams } from './relations-url-state';

describe('relations-url-state', () => {
  it('reads the defaults from an empty link and writes none of them back', () => {
    const state = parseRelations({});
    expect(state).toEqual({
      mode: 'with',
      level: null,
      indicator: null,
      categories: null,
      grades: null,
      sort: 'rho',
      y: null,
      xs: [],
      within: false,
      controls: false,
    });
    expect(Object.values(relationsParams(state)).every((v) => v === null)).toBe(true);
  });

  it('round-trips every key; lists trimmed and without repeats', () => {
    const query = {
      rmode: 'explain',
      rlevel: 'lau',
      rind: 'a/b',
      rcat: 'economy, health,economy',
      rgrade: 'robust',
      rsort: 'grade',
      ry: 'c/d',
      rx: 'e/f,g/h,e/f',
      rwithin: '1',
      rctl: '1',
    };
    const state = parseRelations(query);
    expect(state.categories).toEqual(['economy', 'health']);
    expect(state.xs).toEqual(['e/f', 'g/h']);
    expect(relationsParams(state)).toEqual({
      ...query,
      rcat: 'economy,health',
      rx: 'e/f,g/h',
    });
  });

  it('falls back on unknown modes and sorts', () => {
    const state = parseRelations({ rmode: 'nope', rsort: 'nope' });
    expect(state.mode).toBe('with');
    expect(state.sort).toBe('rho');
  });
});
