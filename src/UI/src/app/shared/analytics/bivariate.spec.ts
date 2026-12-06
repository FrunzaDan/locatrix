import { bivariateCellShort, bivariateCellText, bivariateClasses } from './bivariate';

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
