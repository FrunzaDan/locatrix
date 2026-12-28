import { categoryScale, quantileScale } from '../colour/color-scale';
import { bivariateHighlight, highlightCondition } from './map-highlight';

describe('highlightCondition', () => {
  const scale = quantileScale([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const ink = (c: string) => `ink(${c})`;

  it('is null when nothing is highlighted', () => {
    expect(highlightCondition(null, scale, ink)).toBeNull();
  });

  it('matches a class by its drawn colour', () => {
    const second = scale.classes[1];
    expect(highlightCondition({ kind: 'class', index: 1 }, scale, ink)).toEqual([
      '==',
      ['feature-state', 'color'],
      `ink(${second.color})`,
    ]);
  });

  it('matches a category by its code, for categories may share a colour', () => {
    const categories = Array.from({ length: 11 }, (_, i) => ({ code: i + 1, label: `P${i + 1}` }));
    const parties = categoryScale(categories);
    expect(parties.classes[8].color).toBe(parties.classes[10].color);
    expect(highlightCondition({ kind: 'class', index: 10 }, parties, ink)).toEqual([
      '==',
      ['feature-state', 'value'],
      11,
    ]);
  });

  it('is null for a class the scale does not have', () => {
    expect(highlightCondition({ kind: 'class', index: 99 }, scale, ink)).toBeNull();
  });

  it('matches places without a value by the no-data colour', () => {
    expect(highlightCondition({ kind: 'noData' }, scale, ink)).toEqual([
      'all',
      ['==', ['feature-state', 'color'], `ink(${scale.noDataColor})`],
      ['!', ['==', ['typeof', ['feature-state', 'value']], 'number']],
    ]);
  });

  it('matches coverage gaps only when the scale has them', () => {
    expect(highlightCondition({ kind: 'gap' }, scale, ink)).toBeNull();
    const withGap = { ...scale, gap: { ids: new Set(['a']), label: 'none mapped' } };
    expect(highlightCondition({ kind: 'gap' }, withGap, ink)).toEqual([
      'all',
      ['==', ['feature-state', 'color'], `ink(${scale.noDataColor})`],
      ['==', ['typeof', ['feature-state', 'value']], 'number'],
    ]);
  });

  it('matches a bivariate cell by its value, the cell index y * 3 + x', () => {
    expect(bivariateHighlight(null)).toBeNull();
    const cell = bivariateHighlight({ x: 2, y: 1 });
    expect(cell).toEqual({ kind: 'value', value: 5 });
    expect(highlightCondition(cell, scale, ink)).toEqual(['==', ['feature-state', 'value'], 5]);
  });
});
