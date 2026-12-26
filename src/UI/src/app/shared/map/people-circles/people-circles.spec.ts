import {
  circleRadius,
  circleUnit,
  MapCircles,
  MIN_RADIUS,
  sizeLegend,
  smallestTrue,
} from './people-circles';

const BOX = [20, 43, 30, 48] as const;

function circles(people: readonly number[], unit = 0.004): MapCircles {
  return {
    unit,
    places: people.map((n, i) => ({ id: `p${i}`, at: [25, 45] as const, people: n })),
    describe: () => null,
  };
}

describe('circles sized by people', () => {
  it('gives four times the people four times the area, at every zoom', () => {
    const unit = circleUnit(10_000_000, BOX);
    for (const zoom of [5, 6.4, 9]) {
      const [one, four] = [500_000, 2_000_000].map((n) => circleRadius(n, unit, zoom));
      expect(four / one).toBeCloseTo(2, 6);
    }
  });

  it('gives a person the same room however the people are split into places', () => {
    const unit = circleUnit(1000, BOX);
    const area = (people: readonly number[]) =>
      people.reduce((sum, n) => sum + circleRadius(n, unit, 6) ** 2, 0);
    expect(area([1000])).toBeCloseTo(area([600, 250, 150]), 6);
  });

  it('fits the country’s box: a quarter of it for everyone, where it is 520 px wide', () => {
    const unit = circleUnit(1, BOX);
    const zoom = Math.log2((520 * 360) / (512 * 10));
    const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const height = (520 * (mercator(48) - mercator(43))) / ((10 * Math.PI) / 180);
    expect(Math.PI * circleRadius(1, unit, zoom) ** 2).toBeCloseTo((520 * height) / 4, 3);
  });

  it('has no size without people or a box', () => {
    expect(circleUnit(0, BOX)).toBe(0);
    expect(circleUnit(100, null)).toBe(0);
    expect(circleUnit(100, [20, 43, 20, 48])).toBe(0);
  });

  it('keeps the smallest place a visible dot and knows who that is', () => {
    const unit = circleUnit(10_000_000, BOX);
    expect(circleRadius(0, unit, 5)).toBe(MIN_RADIUS);
    const least = smallestTrue(unit, 5);
    expect(circleRadius(least, unit, 5)).toBeCloseTo(MIN_RADIUS, 6);
    expect(circleRadius(least * 4, unit, 5)).toBeCloseTo(2 * MIN_RADIUS, 6);
  });
});

describe('the size legend', () => {
  it('shows round numbers, smallest first, as large as the map draws them', () => {
    const shown = circles([1_700_000, 40_000, 900]);
    const legend = sizeLegend(shown, 5, 14);
    expect(legend.length).toBe(3);
    expect(legend.map((s) => s.people)).toEqual(
      [...legend.map((s) => s.people)].sort((a, b) => a - b),
    );
    for (const { people, radius } of legend) {
      expect(String(people)).toMatch(/^[125]0*$/);
      expect(radius).toBeLessThanOrEqual(14);
      expect(radius).toBeCloseTo(circleRadius(people, shown.unit, 5), 6);
    }
  });

  it('names smaller numbers as the reader zooms in, and none above the largest place', () => {
    const shown = circles([1_700_000]);
    const top = (zoom: number) => sizeLegend(shown, zoom, 14).at(-1)!.people;
    expect(top(9)).toBeLessThan(top(5));
    expect(sizeLegend(circles([120], 0.5), 2, 14).at(-1)!.people).toBe(100);
  });

  it('is empty without circles', () => {
    expect(sizeLegend(circles([]), 5, 14)).toEqual([]);
    expect(sizeLegend(circles([100], 0), 5, 14)).toEqual([]);
  });
});
