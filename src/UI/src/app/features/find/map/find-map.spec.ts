import { mapValues, MATCH_COLOR, matchScale, megabytes, OTHER_COLOR } from './find-map';

describe('find-map', () => {
  it('fills matches, lightens failures and leaves the unknown without a value', () => {
    const values = mapValues(
      new Map<string, boolean | null>([
        ['A', true],
        ['B', false],
        ['C', null],
      ]),
    );
    expect([...values]).toEqual([
      ['A', 1],
      ['B', 0],
    ]);
    const scale = matchScale('#b0b0b0');
    expect(scale.colorFor(1)).toBe(MATCH_COLOR);
    expect(scale.colorFor(0)).toBe(OTHER_COLOR);
    expect(scale.colorFor(undefined)).toBe('#b0b0b0');
    expect(scale.unranked).toBe(true);
  });

  it('writes a file size in megabytes, nothing when unknown', () => {
    expect(megabytes(7_252_520, 'en')).toBe('7.3 MB');
    expect(megabytes(null, 'en')).toBe('');
    expect(megabytes(0, 'en')).toBe('');
  });
});
