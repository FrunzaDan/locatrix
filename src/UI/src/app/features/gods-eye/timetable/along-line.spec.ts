import { MeasuredLine, metresBetween } from './along-line';

/** A degree on a great circle of a sphere with the Earth's mean radius. */
const DEGREE = 111_195;

describe('a line measured in metres', () => {
  // On the equator east, then north: two stretches of a hundredth of a degree.
  const line = new MeasuredLine([
    [25, 0],
    [25.01, 0],
    [25.01, 0.01],
  ]);

  it('measures between two points, with the meridians closer together away from the equator', () => {
    expect(metresBetween([25, 0], [25.01, 0])).toBeCloseTo(DEGREE / 100, 0);
    expect(metresBetween([25, 60], [25.01, 60])).toBeCloseTo(DEGREE / 200, 0);
    expect(line.length).toBeCloseTo((2 * DEGREE) / 100, 0);
  });

  it('finds the point at a distance, and an end for a distance off the line', () => {
    const half = line.pointAt(DEGREE / 200);
    expect(half[0]).toBeCloseTo(25.005, 5);
    expect(half[1]).toBeCloseTo(0, 5);
    const later = line.pointAt((1.5 * DEGREE) / 100);
    expect(later[0]).toBeCloseTo(25.01, 5);
    expect(later[1]).toBeCloseTo(0.005, 5);
    expect(line.pointAt(-5)).toEqual([25, 0]);
    expect(line.pointAt(1e6)).toEqual([25.01, 0.01]);
  });

  it('gives the direction of the line, the opposite one from its other end', () => {
    expect(line.positionAt(300).bearing).toBe(90);
    expect(line.positionAt(300, true).bearing).toBe(270);
    expect(line.positionAt(2000).bearing).toBe(0);
    expect(line.positionAt(0).bearing).toBe(90);
    expect(line.positionAt(1e6).bearing).toBe(0);
  });

  it('turns little by little through a bend', () => {
    const corner = DEGREE / 100;
    const bearings = [-80, -40, 0, 40, 80].map((d) => line.positionAt(corner + d).bearing!);
    expect(bearings[0]).toBe(90);
    expect(bearings[2]).toBe(45);
    expect(bearings[4]).toBe(0);
    expect(bearings).toEqual([...bearings].sort((a, b) => b - a));
    // Closer to the corner with a shorter reach.
    expect(line.positionAt(corner - 20, false, 15).bearing).toBe(90);
  });

  it('cuts a part with the bends inside it', () => {
    const part = line.cut(DEGREE / 200, (1.5 * DEGREE) / 100);
    expect(part.length).toBe(3);
    expect(part[1]).toEqual([25.01, 0]);
    expect(part[2][1]).toBeCloseTo(0.005, 5);
  });

  it('has a place but no direction on a line of no length', () => {
    const point = new MeasuredLine([
      [25, 45],
      [25, 45],
    ]);
    expect(point.positionAt(0)).toEqual({ lonLat: [25, 45], bearing: null });
  });

  it('passes points at the same place, as a source can repeat one', () => {
    const repeated = new MeasuredLine([
      [25, 0],
      [25, 0],
      [25.01, 0],
      [25.01, 0],
    ]);
    expect(repeated.pointAt(0)).toEqual([25, 0]);
    expect(repeated.pointAt(repeated.length)).toEqual([25.01, 0]);
    expect(repeated.pointAt(repeated.length / 2)[0]).toBeCloseTo(25.005, 6);
  });
});
