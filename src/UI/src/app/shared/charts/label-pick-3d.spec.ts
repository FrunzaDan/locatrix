import { maxLabels, pickLabels } from './label-pick-3d';

const off = { x: false, y: false, z: false };
const pts = [
  { id: 'a', x: 0, y: 0, z: 0 },
  { id: 'b', x: 1, y: 1, z: 1 },
  { id: 'c', x: 0.02, y: 0.02, z: 0.02 },
  { id: 'd', x: 1, y: 0, z: 0 },
];

describe('pickLabels', () => {
  it('walks the order and skips a place too close to one already taken', () => {
    expect(pickLabels(pts, ['a', 'c', 'b', 'd'], off, 5)).toEqual(['a', 'b', 'd']);
  });

  it('stops at the maximum', () => {
    expect(pickLabels(pts, ['a', 'b', 'd'], off, 2)).toEqual(['a', 'b']);
  });

  it('never adds a place outside the order and ignores unknown ids', () => {
    expect(pickLabels(pts, ['zz', 'b'], off, 5)).toEqual(['b']);
    expect(pickLabels(pts, [], off, 5)).toEqual([]);
  });

  it('scales a log axis by its logarithm', () => {
    const p = [
      { id: 'lo', x: 1, y: 0, z: 0 },
      { id: 'mid', x: 100, y: 0, z: 0 },
      { id: 'hi', x: 1_000_000, y: 0, z: 0 },
    ];
    // Linear: lo and mid sit together; on log10 they are a third apart.
    expect(pickLabels(p, ['lo', 'mid', 'hi'], off, 5)).toEqual(['lo', 'hi']);
    expect(pickLabels(p, ['lo', 'mid', 'hi'], { ...off, x: true }, 5)).toEqual(['lo', 'mid', 'hi']);
  });

  it('copes with one point and equal values', () => {
    expect(pickLabels([{ id: 'a', x: 5, y: 5, z: 5 }], ['a'], off, 5)).toEqual(['a']);
  });
});

describe('maxLabels', () => {
  it('is fewer on narrow widths and never more than the points', () => {
    expect(maxLabels(1000, 50)).toBe(5);
    expect(maxLabels(390, 50)).toBe(3);
    expect(maxLabels(1000, 2)).toBe(2);
  });
});
