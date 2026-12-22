import { signed } from './residual-texts';

describe('signed', () => {
  it('signs a residual once, and not at all when it rounds to zero', () => {
    expect(signed(1.44, 1)).toBe('+1.4');
    expect(signed(-1.44, 1)).toBe('−1.4');
    expect(signed(-0.04, 1)).toBe('0.0');
    expect(signed(0.04, 1)).toBe('0.0');
    expect(signed(-12.4, 0, (v) => `${v} lei`)).toBe('−12 lei');
  });
});
