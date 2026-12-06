import {
  ABOVE_SAME,
  aboveArm,
  BELOW_YELLOWS,
  BIVARIATE,
  BIVARIATE_DARK,
  CATEGORICAL,
  CATEGORICAL_DARK,
  categoricalColor,
  CHART_INK,
  CHART_INK_DARK,
  chartInk,
  MAP_INK,
  MAP_INK_DARK,
  mapInk,
  NATURE_GREENS,
  NATURE_GREENS_DARK,
  NO_DATA,
  NO_DATA_DARK,
  noDataColor,
  paletteStyleTokens,
  paletteTokens,
  RATING,
  RATING_DARK,
  RATING_NEUTRAL,
  RATING_SAME,
  ratingArm,
  ratingColor,
  ratingScale,
  SEQUENTIAL_BLUE,
  SEQUENTIAL_BLUE_DARK,
  SEQUENTIAL_ORANGE,
  SEQUENTIAL_ORANGE_DARK,
  sequentialRamp,
  STATUS,
  themedColor,
  CATEGORY_OTHER,
  CATEGORY_OTHER_DARK,
  CATEGORY_VALUES,
  categoryValueColor,
  OWN_COLOR_DARK,
  SEQUENTIAL_NEUTRAL,
  SEQUENTIAL_NEUTRAL_DARK,
} from './palette';

/** WCAG 2 contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** OKLCH lightness of a #rrggbb colour. */
function lightness(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
}

const DARK_SURFACE = CHART_INK_DARK.surface;
const WHITE = CHART_INK.surface;

describe('palette, light and dark (D12)', () => {
  it('keeps the light palette as it was and gives each dark set the same length', () => {
    expect(ratingScale('light')).toBe(RATING);
    expect(ratingScale('dark')).toBe(RATING_DARK);
    expect(RATING_DARK).toHaveLength(RATING.length);
    expect(SEQUENTIAL_BLUE_DARK).toHaveLength(SEQUENTIAL_BLUE.length);
    expect(SEQUENTIAL_ORANGE_DARK).toHaveLength(SEQUENTIAL_ORANGE.length);
    expect(CATEGORICAL_DARK).toHaveLength(CATEGORICAL.length);
    expect(NATURE_GREENS_DARK).toHaveLength(NATURE_GREENS.length);
    expect(chartInk()).toBe(CHART_INK);
    expect(chartInk('dark')).toBe(CHART_INK_DARK);
    expect(mapInk('dark')).toBe(MAP_INK_DARK);
    expect(noDataColor('dark')).toBe(NO_DATA_DARK);
    expect(sequentialRamp('orange', 'dark')).toBe(SEQUENTIAL_ORANGE_DARK);
    expect(sequentialRamp('blue')).toBe(SEQUENTIAL_BLUE);
  });

  it('lifts every rating step to at least 3.2:1 on the dark surface (the light darks are 1.3–2.8:1)', () => {
    expect(contrast(RATING[0], DARK_SURFACE)).toBeLessThan(1.5);
    for (const color of RATING_DARK) {
      expect(contrast(color, DARK_SURFACE)).toBeGreaterThanOrEqual(3.19);
    }
    // The neutral yellow is the same in both themes.
    expect(RATING_DARK[RATING_NEUTRAL]).toBe(RATING[RATING_NEUTRAL]);
  });

  it('still reads worse → better: lightness rises from each end to the neutral yellow', () => {
    const l = RATING_DARK.map(lightness);
    for (let i = 0; i < RATING_NEUTRAL; i++) {
      expect(l[i]).toBeLessThan(l[i + 1]);
    }
    for (let i = RATING_NEUTRAL; i < l.length - 1; i++) {
      expect(l[i]).toBeGreaterThan(l[i + 1]);
    }
    // The worst end stays a red (hue of red: R well above G and B), the best a green (G above R and B).
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const [r0, g0, b0] = rgb(RATING_DARK[0]);
    expect(r0).toBeGreaterThan(g0 + 60);
    expect(r0).toBeGreaterThan(b0 + 60);
    const [r1, g1, b1] = rgb(RATING_DARK[RATING_DARK.length - 1]);
    expect(g1).toBeGreaterThan(r1);
    expect(g1).toBeGreaterThan(b1);
  });

  it('gives the dark scale through the same functions, so no caller picks an index', () => {
    expect(ratingColor(-1, 'dark')).toBe(RATING_DARK[0]);
    expect(ratingColor(1, 'dark')).toBe(RATING_DARK[20]);
    expect(ratingColor(Number.NaN, 'dark')).toBe(NO_DATA_DARK);
    expect(ratingArm('better', 4, 'dark')).toEqual([
      RATING_DARK[13],
      RATING_DARK[15],
      RATING_DARK[18],
      RATING_DARK[20],
    ]);
    expect(aboveArm('higher', 2, 'dark')).toEqual(ratingArm('better', 2, 'dark'));
    // Below a reference without a better side: the yellows in both themes, never red.
    expect(aboveArm('lower', 3, 'dark')).toEqual(aboveArm('lower', 3));
    expect(categoricalColor(0, 'dark')).toBe(CATEGORICAL_DARK[0]);
    expect(categoricalColor(99)).toBe(CATEGORICAL[CATEGORICAL.length - 1]);
  });

  it('keeps every dark ramp, categorical slot and the yellows at least 3:1 on the dark surface', () => {
    for (const color of [
      ...SEQUENTIAL_BLUE_DARK,
      ...SEQUENTIAL_ORANGE_DARK,
      ...CATEGORICAL_DARK,
      ...NATURE_GREENS_DARK,
      ...BELOW_YELLOWS,
      ABOVE_SAME,
    ]) {
      expect(contrast(color, DARK_SURFACE)).toBeGreaterThanOrEqual(3);
    }
    // Sequential ramps keep their order: lightness falls step by step.
    for (const ramp of [SEQUENTIAL_BLUE_DARK, SEQUENTIAL_ORANGE_DARK]) {
      const l = ramp.map(lightness);
      l.slice(1).forEach((v, i) => expect(v).toBeLessThan(l[i]));
    }
  });

  it('keeps chart and map inks readable in both themes', () => {
    expect(contrast(CHART_INK.primary, WHITE)).toBeGreaterThan(15);
    expect(contrast(CHART_INK_DARK.primary, DARK_SURFACE)).toBeGreaterThan(15);
    expect(contrast(CHART_INK.secondary, WHITE)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(CHART_INK_DARK.secondary, DARK_SURFACE)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(MAP_INK_DARK.line, MAP_INK_DARK.background)).toBeGreaterThanOrEqual(3);
    expect(contrast(MAP_INK_DARK.hatch, NO_DATA_DARK)).toBeGreaterThanOrEqual(3);
  });

  it('holds text contrast for the better / worse / lower marks in both themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      const tokens = paletteTokens(theme);
      const surface = chartInk(theme).surface;
      for (const name of ['--lx-better', '--lx-worse', '--lx-lower']) {
        expect(contrast(tokens[name], surface)).toBeGreaterThanOrEqual(4.5);
      }
    }
    // Status colours on screen in dark: the rating's dark steps, each ≥ 3:1 (an icon and a label go with them).
    for (const color of Object.values(STATUS)) {
      expect(contrast(themedColor(color, 'dark'), DARK_SURFACE)).toBeGreaterThanOrEqual(3);
    }
  });

  it('maps a light palette colour to its dark counterpart, once, and leaves everything else alone', () => {
    expect(themedColor(RATING[0], 'light')).toBe(RATING[0]);
    expect(themedColor(RATING[0], 'dark')).toBe(RATING_DARK[0]);
    expect(themedColor(RATING[0].toUpperCase(), 'dark')).toBe(RATING_DARK[0]);
    expect(themedColor(NO_DATA, 'dark')).toBe(NO_DATA_DARK);
    expect(themedColor(CATEGORICAL[0], 'dark')).toBe(CATEGORICAL_DARK[0]);
    expect(themedColor(MAP_INK.separator, 'dark')).toBe(MAP_INK_DARK.separator);
    expect(themedColor(MAP_INK.line, 'dark')).toBe(MAP_INK_DARK.line);
    // The categorical orange is also the orange ramp's second step: the ramp's counterpart wins, so it is one colour.
    expect(themedColor(SEQUENTIAL_ORANGE[1], 'dark')).toBe(SEQUENTIAL_ORANGE_DARK[1]);
    // Nature greens are rating steps: the same counterparts.
    expect(NATURE_GREENS.map((c) => themedColor(c, 'dark'))).toEqual([...NATURE_GREENS_DARK]);
    expect(themedColor('rgba(0,0,0,0)', 'dark')).toBe('rgba(0,0,0,0)');
    expect(themedColor('#123456', 'dark')).toBe('#123456');
  });

  it('writes both themes into one set of light-dark() tokens for the stylesheets', () => {
    const tokens = paletteStyleTokens();
    expect(tokens['--lx-rating-0']).toBe(`light-dark(${RATING[0]}, ${RATING_DARK[0]})`);
    expect(tokens['--lx-no-data']).toBe(`light-dark(${NO_DATA}, ${NO_DATA_DARK})`);
    expect(Object.keys(tokens)).toEqual(Object.keys(paletteTokens()));
  });

  it('gives sensitive indicators a neutral violet ramp, never a rating colour (ADR-0048)', () => {
    expect(SEQUENTIAL_NEUTRAL.length).toBe(SEQUENTIAL_NEUTRAL_DARK.length);
    expect(sequentialRamp('neutral')).toBe(SEQUENTIAL_NEUTRAL);
    expect(sequentialRamp('neutral', 'dark')).toBe(SEQUENTIAL_NEUTRAL_DARK);
    for (const color of [...SEQUENTIAL_NEUTRAL, ...SEQUENTIAL_NEUTRAL_DARK]) {
      expect(RATING as readonly string[]).not.toContain(color);
      expect(RATING_DARK as readonly string[]).not.toContain(color);
    }
    // One hue, light → dark, at least 0.06 apart in lightness; every dark step 3:1 on the dark surface.
    for (const ramp of [SEQUENTIAL_NEUTRAL, SEQUENTIAL_NEUTRAL_DARK]) {
      const l = ramp.map(lightness);
      l.slice(1).forEach((v, i) => expect(l[i] - v).toBeGreaterThanOrEqual(0.059));
    }
    for (const color of SEQUENTIAL_NEUTRAL_DARK) {
      expect(contrast(color, DARK_SURFACE)).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(SEQUENTIAL_NEUTRAL.at(-1)!, WHITE)).toBeGreaterThan(10);
    SEQUENTIAL_NEUTRAL.forEach((c, i) =>
      expect(themedColor(c, 'dark')).toBe(SEQUENTIAL_NEUTRAL_DARK[i]),
    );
  });

  it('colours category values in code order with the categorical slots, the rest one "other" grey', () => {
    expect(CATEGORY_VALUES).toBe(CATEGORICAL);
    expect(categoryValueColor(0)).toBe(CATEGORICAL[0]);
    expect(categoryValueColor(7)).toBe(CATEGORICAL[7]);
    expect(categoryValueColor(8)).toBe(CATEGORY_OTHER);
    expect(categoryValueColor(20, 'dark')).toBe(CATEGORY_OTHER_DARK);
    expect(themedColor(CATEGORY_OTHER, 'dark')).toBe(CATEGORY_OTHER_DARK);
    // "Other" stays apart from the no-data grey in both themes and readable on the dark surface.
    expect(contrast(CATEGORY_OTHER, NO_DATA)).toBeGreaterThanOrEqual(3);
    expect(contrast(CATEGORY_OTHER_DARK, NO_DATA_DARK)).toBeGreaterThanOrEqual(2.5);
    expect(contrast(CATEGORY_OTHER_DARK, DARK_SURFACE)).toBeGreaterThanOrEqual(3);
  });

  it("pairs each value's own colour with a dark one readable on the dark surface", () => {
    for (const [light, dark] of OWN_COLOR_DARK) {
      expect(themedColor(light, 'dark')).toBe(dark);
      expect(contrast(dark, DARK_SURFACE)).toBeGreaterThanOrEqual(3);
    }
    expect(categoryValueColor(0, 'light', true)).toBe(CATEGORICAL[1]);
    expect(categoryValueColor(3, 'light', true)).toBe(CATEGORY_OTHER);
  });

  it('keeps every bivariate cell 3:1 on the dark surface, the light grid unchanged, lightness falling on both axes', () => {
    expect(BIVARIATE_DARK).toHaveLength(BIVARIATE.length);
    // The old "both high" cell was 2.15:1; it must not come back.
    expect(contrast('#3b4994', DARK_SURFACE)).toBeLessThan(2.2);
    expect(BIVARIATE_DARK).not.toContain('#3b4994');
    BIVARIATE_DARK.forEach((c, i) => {
      expect(contrast(c, DARK_SURFACE)).toBeGreaterThanOrEqual(3);
      expect(themedColor(BIVARIATE[i], 'dark')).toBe(c);
      expect(themedColor(BIVARIATE[i], 'light')).toBe(BIVARIATE[i]);
    });
    // Index y * 3 + x: lightness falls by at least 0.04 per step right (x) and up (y), in both themes.
    for (const grid of [BIVARIATE, BIVARIATE_DARK]) {
      for (let y = 0; y < 3; y++) {
        for (let x = 0; x < 3; x++) {
          const here = lightness(grid[y * 3 + x]);
          if (x < 2) {
            expect(here - lightness(grid[y * 3 + x + 1])).toBeGreaterThanOrEqual(0.04);
          }
          if (y < 2) {
            expect(here - lightness(grid[(y + 1) * 3 + x])).toBeGreaterThanOrEqual(0.04);
          }
        }
      }
    }
    expect(new Set(BIVARIATE_DARK).size).toBe(9);
  });
});

describe('rating scale', () => {
  it('has 21 nuances from dark red through neutral yellow to dark green, and grey for no data', () => {
    expect(RATING.length).toBe(21);
    expect(RATING_NEUTRAL).toBe(10);
    expect(ratingColor(-1)).toBe(RATING[0]);
    expect(ratingColor(0)).toBe(RATING_SAME);
    expect(ratingColor(1)).toBe(RATING[20]);
    expect(ratingColor(5)).toBe(RATING[20]);
    expect(ratingColor(Number.NaN)).toBe(NO_DATA);
    expect(RATING).not.toContain(NO_DATA);
    expect(new Set(RATING).size).toBe(RATING.length);
  });

  it('spreads a few classes over one side, nearest the yellow first and the darkest last', () => {
    expect(ratingArm('better', 1)).toEqual([RATING[20]]);
    expect(ratingArm('worse', 1)).toEqual([RATING[0]]);
    expect(ratingArm('better', 4)).toEqual([RATING[13], RATING[15], RATING[18], RATING[20]]);
    expect(ratingArm('worse', 3)).toEqual([RATING[7], RATING[3], RATING[0]]);
    expect(ratingArm('better', 50)).toHaveLength(10);
  });

  it('exposes the palette to stylesheets as custom properties', () => {
    const tokens = paletteTokens();
    expect(tokens['--lx-rating-0']).toBe(RATING[0]);
    expect(tokens['--lx-rating-20']).toBe(RATING[20]);
    expect(tokens['--lx-no-data']).toBe(NO_DATA);
    expect(tokens['--lx-same']).toBe(RATING_SAME);
  });
});
