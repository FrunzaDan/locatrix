/**
 * Data-visualisation palette (light mode). Values come from the validated reference palette of the dataviz
 * method: categorical slots in fixed order (adjacent pairs pass CVD checks), single-hue sequential blue ramp,
 * and chart chrome inks; plus the rating scale (dark red worst → yellow neutral → dark green best) for every colour
 * that says better or worse, and grey for no data. Change colours here only, and re-run the palette validator when doing so.
 */

/** Categorical slots, assigned in this order and never cycled. Max 8 series; Locatrix caps comparisons at 6. */
export const CATEGORICAL = [
  '#257de0',
  '#f47230',
  '#00b894',
  '#f2a600',
  '#ee7fac',
  '#008a17',
  '#6a4ce2',
  '#ec4647',
] as const;

/** Sequential blue ramp, light → dark (steps 100…700), for choropleth magnitude classes. */
export const SEQUENTIAL_BLUE = [
  '#cce3fd',
  '#9dc8f7',
  '#6aabf1',
  '#338ced',
  '#2370cd',
  '#1757ac',
  '#0e3d7e',
] as const;

/**
 * Sequential orange ramp, light → dark, for values of map overlay points: a second hue so points stay apart from a
 * blue choropleth beneath. One hue, monotone lightness, light end at 2.02:1 on white (dataviz validator, ordinal).
 */
export const SEQUENTIAL_ORANGE = ['#f9a26c', '#f47230', '#d65a1c', '#a84313', '#73300f'] as const;

/**
 * The rating scale: the app's one way of saying worse ↔ better, in 21 nuances, worst first. Dark red (0) → red (3) →
 * light red (6) → orange (8) → yellow (10, neutral: "about the same") → light green (12) → green (15) → dark green (20).
 * Interpolated in OKLab between those named anchors, so the steps are even to the eye; lightness rises from both ends
 * to the yellow, so distance from "neutral" also reads as darkness. Red and green are close for red-green colour-blind
 * readers: text ("Better than …", a band's label) and an icon always go with the colour, never colour alone.
 * Use {@link ratingColor} or {@link ratingArm}, never an index picked by hand, outside this file.
 */
export const RATING = [
  '#67000d',
  '#840513',
  '#a10c19',
  '#c0151f',
  '#cf3230',
  '#dd4740',
  '#ec5a4f',
  '#f17442',
  '#f58b2e',
  '#f6ae36',
  '#f4d03f',
  '#d6d358',
  '#b5d66a',
  '#94c761',
  '#71b757',
  '#4aa84e',
  '#3d9444',
  '#31813a',
  '#256e31',
  '#195c28',
  '#0c4a1f',
] as const;

/** Index of the neutral yellow in {@link RATING}; each side has this many nuances. */
export const RATING_NEUTRAL = (RATING.length - 1) / 2;

/** Grey: no data, or unknown. Never a rating colour. */
export const NO_DATA = '#b0b0b0';

/** The rating colour of `t` in [-1, 1]: -1 worst (dark red), 0 neutral (yellow), 1 best (dark green). */
export function ratingColor(t: number): string {
  if (!Number.isFinite(t)) {
    return NO_DATA;
  }
  const clamped = Math.min(Math.max(t, -1), 1);
  return RATING[Math.round(RATING_NEUTRAL + clamped * RATING_NEUTRAL)];
}

/**
 * `count` colours of one side of the scale, nearest the neutral yellow first and the darkest last, spread over the
 * side's nuances so a few classes still span light → dark (one class: the darkest).
 */
export function ratingArm(side: 'better' | 'worse', count: number): string[] {
  const n = Math.max(1, Math.min(Math.floor(count), RATING_NEUTRAL));
  const sign = side === 'better' ? 1 : -1;
  return Array.from({ length: n }, (_, i) =>
    ratingColor((sign * Math.round(((i + 1) * RATING_NEUTRAL) / n)) / RATING_NEUTRAL),
  );
}

/** The neutral yellow: a value equal to (about the same as) its reference. */
export const RATING_SAME = RATING[RATING_NEUTRAL];

/**
 * Below a reference without a better side (an indicator with no direction, owner 2026-12-03): yellow shades, nearest
 * the reference first, deepening to ochre at the minimum. No red: a lower value is not a worse one. Above such a
 * reference takes the rating scale's greens ({@link aboveArm}).
 */
export const BELOW_YELLOWS = [
  '#f8eeae',
  '#f6e696',
  '#f5df7d',
  '#f3d761',
  '#f1cf3c',
  '#dfbc32',
  '#cea927',
  '#bc971c',
  '#ab850f',
  '#9a7300',
] as const;

/** A value equal to a reference without a better side: a pale lime between the yellows and the greens. */
export const ABOVE_SAME = '#eef0c4';

/**
 * Colours for a reference without a better side: `higher` = the rating scale's greens (as {@link ratingArm}),
 * `lower` = {@link BELOW_YELLOWS}; `count` steps nearest the reference first, the deepest last.
 */
export function aboveArm(side: 'higher' | 'lower', count: number): string[] {
  if (side === 'higher') {
    return ratingArm('better', count);
  }
  const n = Math.max(1, Math.min(Math.floor(count), BELOW_YELLOWS.length));
  return Array.from(
    { length: n },
    (_, i) => BELOW_YELLOWS[Math.round(((i + 1) * BELOW_YELLOWS.length) / n) - 1],
  );
}

/**
 * Greens for an overlay of nature (protected areas, `style.hue = "green"`): distinct greens for up to four categories
 * (lime, green, teal-green, dark green), from the rating scale's green side where they fit.
 */
export const NATURE_GREENS = ['#94c761', '#3d9444', '#1a8a6e', '#195c28'] as const;

/**
 * Bivariate 3 × 3 grid (Joshua Stevens' blue–pink scheme), indexed `y * 3 + x`: x grows left → right (teal),
 * y grows bottom → top (pink), both high = dark blue. Two light ramps keep the cells apart for most colour-vision
 * types; the legend and tooltips always give both values as text.
 */
export const BIVARIATE = [
  '#e8e8e8',
  '#ace4e4',
  '#5ac8c8',
  '#dfb0d6',
  '#a5add3',
  '#5698b9',
  '#be64ac',
  '#8c62aa',
  '#3b4994',
] as const;

/**
 * Status colours, from the rating scale (fixed, never themed): green good, orange fair, red poor. Orange sits below 3:1
 * on white and green/red are close for deuteranopes, so they never carry the meaning alone: an icon and a label go
 * with them, and map points also grow with severity.
 */
export const STATUS = {
  good: ratingColor(0.6),
  warning: ratingColor(-0.2),
  critical: ratingColor(-0.7),
} as const;

export const CHART_INK = {
  surface: '#ffffff',
  primary: '#191919',
  secondary: '#666666',
  grid: '#e7e7e7',
  axis: '#c2c2c2',
  noData: NO_DATA,
} as const;

export const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/**
 * The palette as CSS custom properties for stylesheets: `--lx-rating-0` … `--lx-rating-20`, `--lx-better`,
 * `--lx-worse`, `--lx-same`, `--lx-lower`, `--lx-no-data`. Set once on the document root at start-up, so SCSS and TypeScript share
 * one source of colours.
 */
export function paletteTokens(): Readonly<Record<string, string>> {
  return {
    ...Object.fromEntries(RATING.map((c, i) => [`--lx-rating-${i}`, c])),
    '--lx-better': ratingColor(0.7),
    '--lx-worse': ratingColor(-0.7),
    '--lx-same': RATING_SAME,
    // Text-safe ochre (5.2:1 on white) for "lower than" marks of an indicator without a better side.
    '--lx-lower': '#8a6700',
    '--lx-no-data': NO_DATA,
  };
}
