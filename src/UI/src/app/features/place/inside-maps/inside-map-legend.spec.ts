import { indicatorScale, quantileScale } from '../../../shared/colour/color-scale';
import { insideLegend } from './inside-map-legend';

describe('insideLegend', () => {
  const format = (v: number) => String(v);

  it('is null without classes', () => {
    expect(insideLegend(quantileScale([]), format)).toBeNull();
  });

  it('runs from the lowest to the highest value without a reference', () => {
    const legend = insideLegend(quantileScale([1, 2, 3, 4, 5, 6, 7, 8]), format);
    expect(legend?.kind).toBe('range');
    expect(legend?.groups[0].label).toBe('1 – 8');
  });

  it('groups the colours by worse, the same and better against a reference', () => {
    const scale = indicatorScale(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      { direction: 'lower-is-better', aggregation: 'none' },
      { value: 5, label: 'Testland' },
      '2024',
    );
    const legend = insideLegend(scale, format);
    expect(legend?.kind).toBe('reference');
    expect(legend?.groups.length).toBeGreaterThan(1);
    expect(legend?.groups[0].label.toLowerCase()).toContain('worse');
    expect(legend?.groups.at(-1)?.label.toLowerCase()).toContain('better');
  });
});
