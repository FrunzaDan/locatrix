import { conditionLine, joinedWithAnd, opLabel, problemText } from './find-words';

describe('find-words', () => {
  const words = { country: 'Testland', parentLevel: 'region' };

  it('says "best" or "worst" only for a cited direction', () => {
    expect(opLabel('top-tenth', words)).toBe('among the highest 10% of values');
    expect(opLabel('bottom-tenth', words)).toBe('among the lowest 10% of values');
    expect(opLabel('top-tenth', { ...words, direction: 'higher-is-better' })).toBe(
      'among the best 10% (highest values)',
    );
    expect(opLabel('top-tenth', { ...words, direction: 'lower-is-better' })).toBe(
      'among the worst 10% (highest values)',
    );
    expect(opLabel('bottom-tenth', { ...words, direction: 'lower-is-better' })).toBe(
      'among the best 10% (lowest values)',
    );
  });

  it('names the country and the parents’ level', () => {
    expect(opLabel('gt-country', words)).toBe('above the value of Testland');
    expect(opLabel('lt-parent', words)).toBe('below the value of its region');
  });

  it('writes a search in one line', () => {
    expect(
      joinedWithAnd([
        conditionLine('Jobless rate', 'above', '5 %'),
        conditionLine('Population', 'among the highest 10% of values', null),
      ]),
    ).toBe('Jobless rate above 5 % and Population among the highest 10% of values');
  });

  it('says what an address part could not do', () => {
    expect(problemText({ kind: 'level', text: 'mars' }, 'regions')).toBe(
      '“mars” is not a level with values; showing regions.',
    );
    expect(problemText({ kind: 'too-many', count: 2 }, 'regions')).toBe(
      'A search takes at most 5 conditions; 2 more were left out.',
    );
  });
});
