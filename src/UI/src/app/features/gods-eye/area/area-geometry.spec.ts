import {
  AreaShape,
  areaKm2,
  boxMeetsShape,
  boxRelation,
  circleRing,
  formatAreaParam,
  greatCircleKm,
  LngLat,
  MAX_VERTICES,
  measurePath,
  parseAreaParam,
  pointInRing,
  pointInShape,
  ringsRelation,
  ringBox,
  samePoint,
  sameShape,
  segmentsMeet,
  shapeBox,
} from './area-geometry';

const square = (w: number, s: number, e: number, n: number): LngLat[] => [
  [w, s],
  [e, s],
  [e, n],
  [w, n],
];
const polygon = (ring: LngLat[]): AreaShape => ({ kind: 'polygon', ring });
const circle = (lng: number, lat: number, radiusKm: number): AreaShape => ({
  kind: 'circle',
  center: [lng, lat],
  radiusKm,
});

describe('area geometry', () => {
  it('measures great-circle distances per leg and in total', () => {
    // One degree of latitude is 111.195 km on the mean sphere (R 6371.0088 km).
    expect(greatCircleKm([0, 0], [0, 1])).toBeCloseTo(111.195, 2);
    // Bucharest to Cluj-Napoca, about 326 km in a straight line.
    expect(greatCircleKm([26.1025, 44.4268], [23.5899, 46.7712])).toBeCloseTo(325.8, 1);
    const m = measurePath([
      [0, 0],
      [0, 1],
      [0, 3],
    ]);
    expect(m.legs.length).toBe(2);
    expect(m.legs[1]).toBeCloseTo(222.39, 1);
    expect(m.totalKm).toBeCloseTo(333.585, 2);
    expect(measurePath([[0, 0]])).toEqual({ legs: [], totalKm: 0 });
  });

  it('finds points inside polygons (concave too) and circles', () => {
    const l: LngLat[] = [
      [0, 0],
      [2, 0],
      [2, 1],
      [1, 1],
      [1, 2],
      [0, 2],
    ];
    expect(pointInRing([0.5, 0.5], l)).toBe(true);
    expect(pointInRing([1.5, 1.5], l)).toBe(false);
    expect(pointInShape([0.5, 1.5], polygon(l))).toBe(true);
    expect(pointInShape([0, 0.5], circle(0, 0, 60))).toBe(true);
    expect(pointInShape([0, 0.6], circle(0, 0, 60))).toBe(false);
  });

  it('computes areas in km² on the sphere', () => {
    // A 1° × 1° cell at the equator: R² · Δλ · (sin 1° − sin 0°) ≈ 12,363.8 km².
    expect(areaKm2(polygon(square(0, 0, 1, 1)))).toBeCloseTo(12363.8, 0);
    // The order of the corners does not matter.
    expect(areaKm2(polygon(square(0, 0, 1, 1).reverse()))).toBeCloseTo(12363.8, 0);
    // A small circle is close to πr².
    expect(areaKm2(circle(25, 45, 10))).toBeCloseTo(Math.PI * 100, 0);
    expect(areaKm2(polygon([[0, 0]]))).toBe(0);
  });

  it('draws a circle as a ring of corners at the radius', () => {
    const ring = circleRing([25, 45], 10, 16);
    expect(ring.length).toBe(17);
    expect(ring[0]).toEqual(ring[16]);
    for (const p of ring) {
      expect(greatCircleKm([25, 45], p)).toBeCloseTo(10, 6);
    }
    const box = shapeBox(circle(25, 45, 10));
    const ringBounds = ringBox(ring);
    expect(box[1]).toBeCloseTo(ringBounds[1], 3);
    expect(box[3]).toBeCloseTo(ringBounds[3], 3);
    expect(box[0]).toBeLessThanOrEqual(ringBounds[0] + 1e-3);
  });

  it('crosses segments', () => {
    expect(segmentsMeet([0, 0], [2, 2], [0, 2], [2, 0])).toBe(true);
    expect(segmentsMeet([0, 0], [1, 1], [2, 2], [3, 3])).toBe(false);
    expect(segmentsMeet([0, 0], [2, 0], [1, 0], [3, 0])).toBe(true);
  });

  it('says whether a box is wholly inside, partly inside or outside', () => {
    const area = polygon(square(0, 0, 4, 4));
    expect(boxRelation([1, 1, 2, 2], area)).toBe('inside');
    expect(boxRelation([3, 3, 5, 5], area)).toBe('partly');
    expect(boxRelation([5, 5, 6, 6], area)).toBe('outside');
    // The area inside the box: it meets it, though no corner of the box is inside.
    expect(boxRelation([-1, -1, 5, 5], area)).toBe('partly');
    // A circle: corners within the radius, the centre in the box, an edge within the radius.
    const c = circle(0, 0, 200);
    expect(boxRelation([-0.5, -0.5, 0.5, 0.5], c)).toBe('inside');
    expect(boxRelation([-5, -5, 5, 5], c)).toBe('partly');
    expect(boxRelation([1.5, -0.1, 3, 0.1], c)).toBe('partly');
    expect(boxRelation([2, 2, 3, 3], c)).toBe('outside');
    expect(boxMeetsShape([1.5, -0.1, 3, 0.1], c)).toBe(true);
  });

  it('judges outlines: a concave area whose side cuts a place is not wholly around it', () => {
    // A U-shaped area: the notch (1.4–1.6 wide) cuts through the place's middle, though all its corners are inside.
    const u = polygon([
      [0, 0],
      [3, 0],
      [3, 3],
      [1.6, 3],
      [1.6, 1.5],
      [1.4, 1.5],
      [1.4, 3],
      [0, 3],
    ]);
    const place = square(1, 2, 2, 2.5);
    expect(ringsRelation([place], ringBox(place), u)).toBe('partly');
    const lower = square(1, 0.5, 2, 1);
    expect(ringsRelation([lower], ringBox(lower), u)).toBe('inside');
    const away = square(5, 5, 6, 6);
    expect(ringsRelation([away], ringBox(away), u)).toBe('outside');
    // A place around the whole area: none of its corners inside, the area's corners inside it.
    const around = square(-1, -1, 4, 4);
    expect(ringsRelation([around], ringBox(around), u)).toBe('partly');
  });

  it('tells a second click at the same point at the zoom shown', () => {
    // At zoom 10 near 45° a pixel is about 54 m (512 px tiles): 6 px ≈ 324 m.
    expect(samePoint([25, 45], [25.003, 45], 10)).toBe(true);
    expect(samePoint([25, 45], [25.02, 45], 10)).toBe(false);
  });

  it('writes the area in the link and reads it back, rounded', () => {
    const c: AreaShape = { kind: 'circle', center: [26.1025123, 44.4268], radiusKm: 12.3456 };
    expect(formatAreaParam(c)).toBe('c:26.10251,44.4268,12.346');
    expect(parseAreaParam('c:26.10251,44.4268,12.346')).toEqual({
      kind: 'circle',
      center: [26.10251, 44.4268],
      radiusKm: 12.346,
    });
    const p = polygon(square(20, 44, 21, 45));
    expect(formatAreaParam(p)).toBe('p:20 44;21 44;21 45;20 45');
    expect(parseAreaParam('p:20 44;21 44;21 45;20 45')).toEqual(p);
    expect(sameShape(p, parseAreaParam(formatAreaParam(p)))).toBe(true);
    expect(sameShape(p, c)).toBe(false);
  });

  it('ignores an invalid area in the link', () => {
    for (const bad of [
      '',
      'x:1,2,3',
      'c:1,2',
      'c:1,2,0',
      'c:1,2,-4',
      'c:200,2,4',
      'c:1,95,4',
      'c:1,2,abc',
      'c:1e2,2,4',
      'p:1 1;2 2',
      'p:1 1;2 2;3 3',
      'p:1 1;2;3 3',
      'p:1 1;2 2;x 3',
      `p:${Array.from({ length: MAX_VERTICES + 1 }, (_, i) => `${i / 100} ${(i * i) / 1000}`).join(';')}`,
    ]) {
      expect(parseAreaParam(bad), bad).toBeNull();
    }
    expect(parseAreaParam(undefined)).toBeNull();
  });
});
