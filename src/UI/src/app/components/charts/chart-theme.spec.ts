import { chartChrome, chartMotion, TOOLTIP_FOLLOW_S } from './chart-theme';

/** Stubs `matchMedia` so `prefers-reduced-motion: reduce` answers `reduce`. */
function stubMotion(reduce: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
  }));
}

describe('chart motion', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('draws in and glides between data, with a tooltip that keeps up with the pointer', () => {
    stubMotion(false);
    expect(chartMotion()).toMatchObject({
      animation: true,
      animationDuration: 600,
      animationDurationUpdate: 400,
    });
    expect(chartChrome('light').tooltipBase).toMatchObject({
      transitionDuration: TOOLTIP_FOLLOW_S,
      showDelay: 0,
    });
    expect(TOOLTIP_FOLLOW_S).toBeLessThan(0.2);
  });

  it('has no motion under reduced motion: no animation, the tooltip jumps', () => {
    stubMotion(true);
    expect(chartMotion()).toEqual({ animation: false });
    expect(chartChrome('dark').tooltipBase.transitionDuration).toBe(0);
  });
});
