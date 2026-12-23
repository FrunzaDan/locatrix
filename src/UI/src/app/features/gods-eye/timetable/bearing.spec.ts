import { bearingBetween } from './bearing';

describe('bearing between two stops', () => {
  it('is in degrees clockwise from north', () => {
    expect(bearingBetween(25, 45, 25, 46)).toBe(0);
    expect(bearingBetween(0, 0, 1, 0)).toBe(90);
    expect(bearingBetween(25, 46, 25, 45)).toBe(180);
    expect(bearingBetween(1, 0, 0, 0)).toBe(270);
  });

  it('stays below 360 just west of north', () => {
    expect(bearingBetween(25, 45, 24.999, 46)).toBe(0);
  });

  it('takes the narrowing of the meridians into account', () => {
    // A degree of longitude at 45° north is about 0.7 of a degree of latitude: not 45°.
    expect(bearingBetween(25, 45, 26, 46)).toBe(35);
  });

  it('is none between two stops at the same position', () => {
    expect(bearingBetween(25, 45, 25, 45)).toBeNull();
  });
});
