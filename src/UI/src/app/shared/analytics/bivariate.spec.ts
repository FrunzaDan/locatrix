import {
  bivariateCellShort,
  bivariateCellText,
  bivariateClasses,
  bivariateColors,
  bivariateColorText,
} from './bivariate';
import { BIVARIATE_ABOVE, BIVARIATE_BOTH_RATED, BIVARIATE_RATED } from '../../core/theme/palette';

describe('bivariate classes', () => {
  it('splits both variables into thirds and gives each place its grid cell', () => {
    const x = new Map(['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => [id, i + 1] as const));
    const y = new Map([
      ['a', 60],
      ['b', 50],
      ['c', 40],
      ['d', 30],
      ['e', 20],
      ['f', 10],
      ['only-y', 5],
    ]);

    const result = bivariateClasses(x, y);

    expect(result.count).toBe(6);
    // a: lowest x, highest y → top-left (y 2, x 0); f: highest x, lowest y → bottom-right (y 0, x 2).
    expect(result.cells.get('a')).toBe(6);
    expect(result.cells.get('f')).toBe(2);
    expect(result.cells.get('c')).toBe(4);
    expect(result.cells.has('only-y')).toBe(false);
    expect(result.xRanges).toEqual([
      [1, 3],
      [3, 5],
      [5, 6],
    ]);
    expect(result.yRanges[0][0]).toBe(10);
    expect(result.yRanges.at(-1)?.[1]).toBe(60);
  });

  it('copes with ties and with no shared places', () => {
    const zeros = new Map([
      ['a', 0],
      ['b', 0],
      ['c', 0],
      ['d', 9],
    ]);
    const tied = bivariateClasses(zeros, zeros);
    expect(tied.xRanges.length).toBeLessThan(3);
    expect(tied.cells.get('a')).toBe(0);

    const none = bivariateClasses(new Map([['a', 1]]), new Map([['b', 1]]));
    expect(none.count).toBe(0);
    expect(none.xRanges).toEqual([]);
  });

  it('says what a cell’s colour means in words', () => {
    expect(bivariateCellText(0, 'Population', 'GDP')).toBe('Population: low third; GDP: low third');
    expect(bivariateCellText(2, 'Population', 'GDP')).toBe(
      'Population: high third; GDP: low third',
    );
    expect(bivariateCellText(7, 'Population', 'GDP')).toBe(
      'Population: middle third; GDP: high third',
    );
    expect(bivariateCellShort(7)).toBe('middle / high');
  });
});

describe('bivariate colours (ADR-0015: red only for worse, else yellow low to green high)', () => {
  const higher = { direction: 'higher-is-better' } as const;
  const lower = { direction: 'lower-is-better' } as const;
  const LOW_LOW = 0;
  const HIGH_X = 2;
  const HIGH_Y = 6;
  const HIGH_HIGH = 8;

  it('goes from pale yellow to dark green without a better side, never red', () => {
    const colors = bivariateColors({}, {});
    expect(colors).toEqual(BIVARIATE_ABOVE);
    expect(bivariateColorText({}, {})).toContain('Yellow to green: the first indicator');
  });

  it('gives the hue to the indicator with a better side and the depth to the other', () => {
    const [paleRed, , paleGreen, , , , darkRed, , darkGreen] = BIVARIATE_RATED;
    // First: a high value is worse. Far from care and old: dark red.
    const first = bivariateColors(lower, {});
    expect(first[HIGH_HIGH]).toBe(darkRed);
    expect(first[HIGH_X]).toBe(paleRed);
    expect(first[LOW_LOW]).toBe(paleGreen);
    expect(first[HIGH_Y]).toBe(darkGreen);
    expect(bivariateColorText(lower, {})).toContain('Red to green: the first indicator');
    // Second: a high value is better; the first makes it darker.
    const second = bivariateColors({}, higher);
    expect(second[HIGH_HIGH]).toBe(darkGreen);
    expect(second[HIGH_Y]).toBe(paleGreen);
    expect(second[LOW_LOW]).toBe(paleRed);
    expect(second[HIGH_X]).toBe(darkRed);
    expect(bivariateColorText({}, higher)).toContain('Red to green: the second indicator');
  });

  it('makes both worse dark red and both better dark green when both have a better side', () => {
    const colors = bivariateColors(lower, higher);
    expect(colors[HIGH_X]).toBe(BIVARIATE_BOTH_RATED[0]);
    expect(colors[HIGH_Y]).toBe(BIVARIATE_BOTH_RATED[8]);
    expect(colors[4]).toBe(BIVARIATE_BOTH_RATED[4]);
    expect(bivariateColorText(lower, higher)).toContain('Dark red: both are worse');
  });
});
