import { ColorScale, indicatorScale, quantileScale } from '../../../shared/colour/color-scale';
import { compactLegend, neighbourhoodBox, sameBox } from './place-overview-map';

const plain = (v: number) => String(v);

describe('neighbourhoodBox', () => {
  it('grows a box by the margin on each side, around the same centre', () => {
    const [x0, y0, x1, y1] = neighbourhoodBox([10, 40, 12, 41], 0.5, 0);
    expect(x0).toBeCloseTo(9);
    expect(x1).toBeCloseTo(13);
    expect(y0).toBeCloseTo(39.5);
    expect(y1).toBeCloseTo(41.5);
  });

  it('gives a small place at least the minimum span', () => {
    const [x0, y0, x1, y1] = neighbourhoodBox([20, 45, 20.01, 45.01], 0.6, 0.3);
    expect(x1 - x0).toBeCloseTo(0.3);
    expect(y1 - y0).toBeCloseTo(0.3);
    expect((x0 + x1) / 2).toBeCloseTo(20.005);
  });

  it('stays inside what a web map can show', () => {
    expect(neighbourhoodBox([170, 80, 179, 84], 1, 0)).toEqual([161, 76, 180, 85]);
  });
});

describe('sameBox', () => {
  it('compares boxes by value', () => {
    expect(sameBox([0, 0, 1, 1], [0, 0, 1, 1])).toBe(true);
    expect(sameBox([0, 0, 1, 1], [0, 0, 1, 2])).toBe(false);
    expect(sameBox(null, null)).toBe(true);
    expect(sameBox(null, [0, 0, 1, 1])).toBe(false);
  });
});

describe('compactLegend', () => {
  it('has nothing to say without values', () => {
    expect(compactLegend(quantileScale([]), plain)).toBeNull();
  });

  it('runs from worse to better against the country, with words and thumbs', () => {
    const scale = indicatorScale(
      [10, 20, 30, 40, 50],
      { direction: 'higher-is-better', aggregation: 'none' },
      { value: 30, label: 'Testland' },
    );
    const legend = compactLegend(scale, plain)!;
    expect(legend.kind).toBe('reference');
    const words = legend.groups.map((g) => g.label);
    expect(words[0]).toBe('Worse than Testland');
    expect(words.at(-1)).toBe('Better than Testland');
    expect(legend.groups[0].icon).toBe('thumb_down');
    expect(legend.groups[0].tone).toBe('lx-verdict-worse');
    expect(legend.groups.at(-1)!.icon).toBe('thumb_up');
    const total = legend.groups.reduce((n, g) => n + g.swatches.length, 0);
    expect(total).toBe(scale.classes.length);
  });

  it('puts the low values on the better side when lower is better', () => {
    const scale = indicatorScale(
      [10, 20, 30, 40, 50],
      { direction: 'lower-is-better', aggregation: 'none' },
      { value: 30, label: 'Testland' },
    );
    const legend = compactLegend(scale, plain)!;
    const better = legend.groups.at(-1)!;
    expect(better.label).toBe('Better than Testland');
    // The best class (the lowest values) ends the line.
    const lowest = [...scale.classes].sort((a, b) => a.from - b.from)[0];
    expect(better.swatches.at(-1)!.color).toBe(lowest.color);
  });

  it('says higher and lower, never worse, for an indicator without a direction', () => {
    const scale = indicatorScale(
      [10, 20, 30, 40, 50],
      { aggregation: 'none' },
      { value: 30, label: 'Testland' },
    );
    const legend = compactLegend(scale, plain)!;
    const words = legend.groups.map((g) => g.label).join(' | ');
    expect(words).toContain('Lower than Testland');
    expect(words).toContain('Higher than Testland');
    expect(words).not.toContain('Worse');
    expect(legend.groups[0].tone).toBe('lx-verdict-lower');
  });

  it('gives a scale without a reference its lowest and highest values', () => {
    const scale: ColorScale = {
      classes: [
        { color: '#222', from: 5, to: 9 },
        { color: '#111', from: 1, to: 5 },
      ],
      noDataColor: '#ccc',
      colorFor: () => '#111',
    };
    const legend = compactLegend(scale, plain)!;
    expect(legend.kind).toBe('range');
    expect(legend.groups[0].label).toBe('1 – 9');
    expect(legend.groups[0].swatches.map((s) => s.color)).toEqual(['#111', '#222']);
  });

  it('lists categories with their labels', () => {
    const scale: ColorScale = {
      classes: [
        { color: '#a00', from: 1, to: 1, label: 'Red party' },
        { color: '#00a', from: 2, to: 2, label: 'Blue party' },
      ],
      noDataColor: '#ccc',
      colorFor: () => '#a00',
    };
    const legend = compactLegend(scale, plain)!;
    expect(legend.kind).toBe('categories');
    expect(legend.groups[0].swatches.map((s) => s.label)).toEqual(['Red party', 'Blue party']);
  });
});
