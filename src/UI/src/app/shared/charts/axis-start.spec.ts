import { axisFloor, axisLeavesOutZero } from './axis-start';

describe('axisLeavesOutZero', () => {
  it('is true for values far from 0 beside their range', () => {
    expect(axisLeavesOutZero([19_947_311, 19_036_031])).toBe(true);
    expect(axisLeavesOutZero([-20, -19])).toBe(true);
    expect(axisLeavesOutZero([42])).toBe(true);
  });

  it('is false when the axis reaches 0', () => {
    expect(axisLeavesOutZero([0, 5])).toBe(false);
    expect(axisLeavesOutZero([-3, 4])).toBe(false);
    expect(axisLeavesOutZero([1, 100])).toBe(false);
    expect(axisLeavesOutZero([])).toBe(false);
  });
});

describe('axisFloor', () => {
  it('is 0 when the axis reaches it, else the round step under the lowest value', () => {
    expect(axisFloor([900, 7100])).toBe(0);
    expect(axisFloor([19_043_151, 19_947_311])).toBe(19_000_000);
    expect(axisFloor([-3, 4])).toBe(-3);
  });
});
