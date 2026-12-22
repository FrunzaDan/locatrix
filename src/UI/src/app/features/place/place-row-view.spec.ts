import { decimalsApart } from './place-row-view';

describe('decimalsApart', () => {
  it('keeps the indicator’s decimals when the two already read differently, or are equal', () => {
    expect(decimalsApart(7, 3.9, 0)).toEqual({ value: 0, reference: 0 });
    expect(decimalsApart(0, 0, 0)).toEqual({ value: 0, reference: 0 });
  });

  it('gives the reference the decimals it needs', () => {
    // "0 units, lower than the average (0.03 units)".
    expect(decimalsApart(0, 0.03, 0)).toEqual({ value: 0, reference: 2 });
    expect(decimalsApart(0, 0.004, 1)).toEqual({ value: 1, reference: 3 });
    expect(decimalsApart(18.34, 18.27, 1)).toEqual({ value: 1, reference: 2 });
  });

  it('gives the value more only when its own rounding hides the side it lies on', () => {
    // 0.19 beside "higher than (0.191)" would contradict itself: 0.194 beside 0.191.
    expect(decimalsApart(0.1944, 0.1911, 2)).toEqual({ value: 3, reference: 3 });
  });

  it('keeps the indicator’s decimals for a difference too small to write', () => {
    expect(decimalsApart(1, 1 + 1e-9, 0)).toEqual({ value: 0, reference: 0 });
  });
});
