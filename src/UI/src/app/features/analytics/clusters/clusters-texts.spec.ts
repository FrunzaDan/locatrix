import { moranText } from './clusters-texts';

describe('moranText', () => {
  it('never writes a negative zero: a fourth decimal shows, or a plain zero', () => {
    expect(moranText(0.4567)).toBe('0.457');
    expect(moranText(-1 / 41)).toBe('-0.024');
    expect(moranText(-1 / 3180)).toBe('-0.0003');
    expect(moranText(-0.00001)).toBe('0.000');
    expect(moranText(0)).toBe('0.000');
  });
});
