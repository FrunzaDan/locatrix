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

export const CHART_INK = {
  surface: '#ffffff',
  primary: '#191919',
  secondary: '#666666',
  grid: '#e7e7e7',
  axis: '#c2c2c2',
  noData: '#efefef',
} as const;

export const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
