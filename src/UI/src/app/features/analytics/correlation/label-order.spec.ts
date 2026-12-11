import { describe, expect, it } from 'vitest';
import { labelOrder } from './label-order';

const points = [
  { id: 'a', x: 1, y: 10 },
  { id: 'b', x: 2, y: 20 },
  { id: 'c', x: 3, y: 30 },
  { id: 'd', x: 4, y: 25 },
  { id: 'e', x: 100, y: 15 },
];

describe('labelOrder', () => {
  it('puts the named places first, then the ends of each axis, then the rest', () => {
    const order = labelOrder(points, ['d'], false);
    expect(order[0]).toBe('d');
    // x: highest e, lowest a; y: highest c, lowest a (already in).
    expect(order.slice(1, 4)).toEqual(['e', 'a', 'c']);
    expect(order).toHaveLength(5);
    expect(new Set(order).size).toBe(5);
  });

  it('names only the reading’s places on sensitive data', () => {
    expect(labelOrder(points, ['b', 'zz'], true)).toEqual(['b']);
  });

  it('takes the third axis into account on the 3D chart', () => {
    const three = points.map((p, i) => ({ ...p, z: i === 1 ? 99 : 0 }));
    const order = labelOrder(three, [], false);
    expect(order.slice(0, 5)).toContain('b');
  });

  it('is empty without points and ignores unknown ids', () => {
    expect(labelOrder([], ['a'], false)).toEqual([]);
    expect(labelOrder(points, ['zz'], false)).not.toContain('zz');
  });
});
