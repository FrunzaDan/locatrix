import { mapValues, MATCH_COLOR, matchScale, OTHER_COLOR } from './find-map';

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
});
