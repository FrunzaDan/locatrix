import { neighbourhoodBox, sameBox } from './place-overview-map';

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
