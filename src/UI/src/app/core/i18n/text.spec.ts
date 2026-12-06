import { fold, lowerFirst } from './text';

describe('fold', () => {
  it('ignores case and diacritics, including both cedilla and comma forms', () => {
    expect(fold('Brașov')).toBe('brasov');
    expect(fold('BRAŞOV')).toBe('brasov');
    expect(fold('Timiș')).toBe(fold('TIMIS'));
  });
});

describe('lowerFirst', () => {
  it('lower-cases only the first letter, keeping acronyms', () => {
    expect(lowerFirst('Municipality (UAT)')).toBe('municipality (UAT)');
    expect(lowerFirst('')).toBe('');
  });

  it('leaves a leading acronym as it is', () => {
    expect(lowerFirst('UAT')).toBe('UAT');
    expect(lowerFirst('NUTS 3 region')).toBe('NUTS 3 region');
    expect(lowerFirst('Județ')).toBe('județ');
    expect(lowerFirst('A')).toBe('a');
  });
});
