/**
 * Data-visualisation palette (light mode). Values come from the validated reference palette of the dataviz
 * method: categorical slots in fixed order (adjacent pairs pass CVD checks), single-hue sequential blue ramp,
 * and chart chrome inks. Change colours here only, and re-run the palette validator when doing so.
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
 * Better ↔ worse around a reference value (the national value, ADR-0015): two arms, light → dark with the distance
 * from the reference. Blue = better, red = worse; step i of both arms has the same OKLCH lightness and chroma. Each
 * arm passes the dataviz validator as an ordinal one-hue ramp (light end ≥ 2:1 on white), the blue/red pairs and the
 * grey pass CVD separation and the normal-vision floor (all pairs, the no-data grey included). The grey marks a value
 * equal to the reference. Text always says "better" or "worse" too: colour never carries it alone.
 */
export const DIVERGING = {
  better: ['#84b9f3', '#338ced', '#1757ac'],
  worse: ['#ee9b94', '#de5955', '#9d2b2c'],
  same: '#8f8f8f',
} as const;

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
 * Status colours of the dataviz reference palette (fixed, never themed): whether a value is good or bad. Warning sits
 * below 3:1 on white and good/critical are close for deuteranopes, so they never carry the meaning alone: an icon and
 * a label go with them, and map points also grow with severity.
 */
export const STATUS = {
  good: '#0aac23',
  warning: '#fbb315',
  critical: '#dc3c3d',
} as const;

export const CHART_INK = {
  surface: '#ffffff',
  primary: '#191919',
  secondary: '#666666',
  grid: '#e7e7e7',
  axis: '#c2c2c2',
  noData: '#efefef',
} as const;

export const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
