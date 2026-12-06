import { reducedMotion, settle, SETTLE_MS } from './motion';

const media = (reduce: boolean) => ({
  matchMedia: (query: string) =>
    ({ matches: reduce && query.includes('reduce') }) as MediaQueryList,
});

describe('motion', () => {
  it('reads the reduced-motion preference, false without matchMedia', () => {
    expect(reducedMotion(media(true))).toBe(true);
    expect(reducedMotion(media(false))).toBe(false);
    expect(reducedMotion(undefined)).toBe(false);
  });

  it('settles changed content once, quietly, and never under reduced motion', () => {
    const calls: unknown[][] = [];
    const el = { animate: (...args: unknown[]) => (calls.push(args), {}) as Animation };
    expect(settle(el, media(false))).toBe(true);
    expect(calls.length).toBe(1);
    expect((calls[0][1] as KeyframeAnimationOptions).duration).toBe(SETTLE_MS);
    expect(settle(el, media(true))).toBe(false);
    expect(settle(null, media(false))).toBe(false);
    expect(calls.length).toBe(1);
  });
});
