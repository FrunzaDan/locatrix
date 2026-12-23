/**
 * Data-visualisation palette, light and dark (D12). Values come from the validated reference palette of the dataviz
 * method: categorical slots in fixed order (adjacent pairs pass CVD checks) and chart chrome inks; plus the rating scale (dark red worst → yellow neutral → dark green best) for every colour
 * that says better or worse, and grey for no data. Change colours here only, and re-run the palette validator when doing so.
 *
 * The standard (ADR-0095, held by `colour-standard.spec.ts`): a colour that stands for a VALUE is on the red → orange →
 * yellow → green scale and nowhere else; the categorical slots, violet and nature greens only tell THINGS apart. A new
 * colour here must be sorted into one of the two in that spec.
 *
 * Dark mode is selected, not flipped: each dark set is the light one with the steps that fall below 3:1 on the dark
 * chart surface ({@link CHART_INK_DARK}.surface, #191919) lifted in OKLCH lightness (hue kept, order kept, each arm
 * remapped evenly so no two steps merge), except the categorical slots, which take the reference palette's dark column.
 * Scales keep producing the light colours; whatever draws them on screen (map, legend, charts) passes each colour
 * through {@link themedColor}, so a page never picks a dark index by hand.
 */

/** The two themes a colour can be drawn for. */
export type ColorTheme = 'light' | 'dark';

/** Categorical slots, assigned in this order and never cycled. Max 8 series; Clar caps comparisons at 6. */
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

/**
 * Categorical slots for the dark surface: the reference palette's dark column (all eight ≥ 3:1 on #191919, worst
 * adjacent CVD ΔE 10.1, normal-vision ΔE 21.1; validator, dark mode).
 */
export const CATEGORICAL_DARK = [
  '#338ced',
  '#e76624',
  '#00a888',
  '#d28e05',
  '#e24d8b',
  '#0aac23',
  '#9887ef',
  '#eb6263',
] as const;

/**
 * Sequential violet ramp, light → dark, for sensitive indicators without a better side (ADR-0048: census identity, elections):
 * magnitude only, in a hue that is neither the rating scale's red/yellow/green nor another data colour, so a
 * dark place never reads as better or worse. One hue (OKLCH h 305), lightness 0.93 → 0.36 in even steps (dataviz
 * validator, ordinal: monotone, adjacent ΔL ≥ 0.06); its lightest step recedes towards
 * the surface (1.24:1 on white) and the darkest is 11.6:1.
 */
export const SEQUENTIAL_NEUTRAL = [
  '#eee2fe',
  '#dac1f8',
  '#c39dee',
  '#a878db',
  '#8b57be',
  '#6c3c9a',
  '#4d2472',
] as const;

/**
 * {@link SEQUENTIAL_NEUTRAL} on the dark surface: the light end kept, lightness 0.93 → 0.54 so the darkest step clears
 * 3.24:1 on #191919 (validator, ordinal, dark: all checks pass).
 */
export const SEQUENTIAL_NEUTRAL_DARK = [
  '#eee2fe',
  '#ddc8f8',
  '#cdaef2',
  '#bc93eb',
  '#ab7bde',
  '#9864cd',
  '#8551b8',
] as const;

/**
 * Colours of a categorical indicator's values (ADR-0048: the mayor's party) and of a full bar's parts, assigned in the
 * catalog's code order: the {@link CATEGORICAL} slots, validated in that order. A ninth and later value is never a
 * generated hue: they share {@link CATEGORY_OTHER}. Places on a map touch in any
 * pair, and no more than three slots pass the all-pairs floors (dataviz reference palette), so the legend, the
 * tooltip, the table and the place panel always print the value's label (the relief rule): colour never carries it alone.
 */
export const CATEGORY_VALUES = CATEGORICAL;

/**
 * The {@link CATEGORICAL} slots left to values without their own colour when an indicator's catalog gives some values
 * their own (ADR-0048 amendment: the main parties): orange, pink and violet, leaving out the blue, teal, yellow, green
 * and red that would make another value look like one of those parties. A fourth and later such value shares
 * {@link CATEGORY_OTHER}.
 */
export const BESIDE_OWN_SLOTS = [1, 4, 6] as const;

/**
 * The light colours catalogs give values of their own (the main parties' red, blue, cyan, yellow and green), each with
 * its dark-theme colour, lifted to ≥ 3:1 on #191919. A colour not listed here is drawn as is in both themes.
 */
export const OWN_COLOR_DARK: ReadonlyMap<string, string> = new Map([
  ['#d62b2b', '#ef5b55'],
  ['#1f5fbf', '#5b93ee'],
  ['#00a6d6', '#2cc2ee'],
  ['#f2c200', '#f2c94c'],
  ['#1e9e3e', '#3fbd5c'],
]);

/**
 * The shared colour of category values past the eighth: a dark grey, apart from the no-data grey (3.08:1 against it
 * on white). Listed by label in the legend like every other value.
 */
export const CATEGORY_OTHER = '#5c5c5c';

/** {@link CATEGORY_OTHER} on the dark surface: a light grey (6.97:1 on #191919, 2.53:1 against the dark no-data grey). */
export const CATEGORY_OTHER_DARK = '#a3a3a3';

/**
 * The colour of the category value at `index` in the catalog's order (0-based): its slot, or the shared "other". With
 * `besideOwn` (some values of the indicator have their own colour), `index` counts only the values without one and the
 * slots are {@link BESIDE_OWN_SLOTS}.
 */
export function categoryValueColor(
  index: number,
  theme: ColorTheme = 'light',
  besideOwn = false,
): string {
  const i = Math.floor(index);
  const slots: readonly number[] = besideOwn ? BESIDE_OWN_SLOTS : CATEGORY_VALUES.map((_, s) => s);
  if (i >= 0 && i < slots.length) {
    return categoricalColor(slots[i], theme);
  }
  return theme === 'dark' ? CATEGORY_OTHER_DARK : CATEGORY_OTHER;
}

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

/**
 * {@link RATING} on the dark surface. The dark reds and greens (1.3–2.8:1 on #191919) would sink into it, so each arm
 * is remapped in OKLCH lightness from the neutral yellow (kept) to its far end at 3.2:1 (dark red #ae4b48, dark green
 * #3c7547), hue and order kept: worse still reads red → orange → yellow, better yellow → green, and distance from the
 * neutral still reads as darkness. Every step ≥ 3.2:1 on #191919. Neighbouring nuances ΔE 2.9–6.6 (light 4.2–8.3); a map's
 * four classes per side ({@link ratingArm}) stay ≥ 7.6 apart (light ≥ 10.1).
 */
export const RATING_DARK = [
  '#ae4b48',
  '#c54d49',
  '#db4f4a',
  '#f2504a',
  '#fa5d54',
  '#fe6d62',
  '#fe8073',
  '#fe9167',
  '#fda15a',
  '#ffb641',
  '#f4d03f',
  '#d8d55a',
  '#b8d96d',
  '#9dd06a',
  '#7fc665',
  '#5ebc61',
  '#57ad5c',
  '#509f57',
  '#499152',
  '#43834d',
  '#3c7547',
] as const;

/** Index of the neutral yellow in {@link RATING}; each side has this many nuances. */
export const RATING_NEUTRAL = (RATING.length - 1) / 2;

/** Grey: no data, or unknown. Never a rating colour. */
export const NO_DATA = '#b0b0b0';

/** No data on the dark surface: a grey that recedes (2.75:1 on #191919) as the light one does on white (2.17:1). */
export const NO_DATA_DARK = '#5f5f5f';

/** The rating scale of a theme ({@link RATING} or {@link RATING_DARK}). */
export function ratingScale(theme: ColorTheme = 'light'): readonly string[] {
  return theme === 'dark' ? RATING_DARK : RATING;
}

/** Grey for no data in a theme. */
export function noDataColor(theme: ColorTheme = 'light'): string {
  return theme === 'dark' ? NO_DATA_DARK : NO_DATA;
}

/** The rating colour of `t` in [-1, 1]: -1 worst (dark red), 0 neutral (yellow), 1 best (dark green). */
export function ratingColor(t: number, theme: ColorTheme = 'light'): string {
  if (!Number.isFinite(t)) {
    return noDataColor(theme);
  }
  const clamped = Math.min(Math.max(t, -1), 1);
  return ratingScale(theme)[Math.round(RATING_NEUTRAL + clamped * RATING_NEUTRAL)];
}

/**
 * `count` colours of one side of the scale, nearest the neutral yellow first and the darkest last, spread over the
 * side's nuances so a few classes still span light → dark (one class: the darkest).
 */
export function ratingArm(
  side: 'better' | 'worse',
  count: number,
  theme: ColorTheme = 'light',
): string[] {
  const n = Math.max(1, Math.min(Math.floor(count), RATING_NEUTRAL));
  const sign = side === 'better' ? 1 : -1;
  return Array.from({ length: n }, (_, i) =>
    ratingColor((sign * Math.round(((i + 1) * RATING_NEUTRAL) / n)) / RATING_NEUTRAL, theme),
  );
}

/**
 * Low → high for a plain magnitude without a reference (classes of an overlay: inhabitants of a grid cell): yellow
 * (low) to dark green (high), steps of the rating scale's better side, lightness falling. The site has no blue or
 * orange ramp (owner, 2026-12-21).
 */
export const SEQUENTIAL = [10, 11, 12, 14, 16, 18, 20].map((i) => RATING[i]);

/** The neutral yellow: a value equal to (about the same as) its reference. */
export const RATING_SAME = RATING[RATING_NEUTRAL];

/**
 * Below a reference without a better side (an indicator with no direction, owner 2026-12-03; both themes: the deepest
 * ochre is still 4.0:1 on #191919): yellow shades, nearest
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

/** A value equal to a reference without a better side: a pale lime between the yellows and the greens (both themes). */
export const ABOVE_SAME = '#eef0c4';

/**
 * Colours for a reference without a better side: `higher` = the rating scale's greens (as {@link ratingArm}),
 * `lower` = {@link BELOW_YELLOWS}; `count` steps nearest the reference first, the deepest last.
 */
export function aboveArm(
  side: 'higher' | 'lower',
  count: number,
  theme: ColorTheme = 'light',
): string[] {
  if (side === 'higher') {
    return ratingArm('better', count, theme);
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

/** {@link NATURE_GREENS} on the dark surface: the rating scale's dark steps where they come from it; the teal is kept. */
export const NATURE_GREENS_DARK = ['#9dd06a', '#57ad5c', '#1a8a6e', '#43834d'] as const;

/**
 * The grids of a two-indicator (3 × 3) map, in the app's one scheme (owner 2026-12-21: no pink, blue or teal). Indexed
 * `depth * 3 + hue`: one indicator gives the hue, the other makes it darker. `bivariateColors` picks the grid and
 * turns it to the indicators' directions.
 *
 * Without a better side: yellow (low) → lime → green (high), as {@link aboveArm}; never red.
 */
export const BIVARIATE_ABOVE = [
  '#f6e696',
  '#c9dc7c',
  '#8ccf86',
  '#f1cf3c',
  '#9bb53c',
  '#3d9444',
  '#ab850f',
  '#667a1f',
  '#0c4a1f',
] as const;

/** One indicator has a better side and gives the hue: red (worse) → yellow → green (better); the other the depth. */
export const BIVARIATE_RATED = [
  '#ec5a4f',
  '#f6e696',
  '#94c761',
  '#c0151f',
  '#f1cf3c',
  '#3d9444',
  '#67000d',
  '#ab850f',
  '#0c4a1f',
] as const;

/**
 * Both indicators have a better side, indexed `second * 3 + first` from worse to better: both worse dark red, both
 * better dark green, the middle yellow; one better and the other worse is ochre (first better) or orange.
 */
export const BIVARIATE_BOTH_RATED = [
  '#67000d',
  '#dd4740',
  '#ab850f',
  '#c0151f',
  '#f4d03f',
  '#4aa84e',
  '#f58b2e',
  '#94c761',
  '#0c4a1f',
] as const;

/**
 * Status colours, from the rating scale (fixed meaning): green good, orange fair, red poor. Orange sits below 3:1
 * on white and green/red are close for deuteranopes, so they never carry the meaning alone: an icon and a label go
 * with them, and map points also grow with severity. On the dark surface they are drawn as the rating scale's dark
 * steps ({@link themedColor}): 6.3, 8.7 and 5.0:1 on #191919.
 */
export const STATUS = {
  good: ratingColor(0.6),
  warning: ratingColor(-0.2),
  critical: ratingColor(-0.7),
} as const;

/** The inks of a chart's chrome: its surface, text, grid and axes, and the no-data grey. */
export interface ChartInk {
  readonly surface: string;
  readonly primary: string;
  readonly secondary: string;
  readonly grid: string;
  readonly axis: string;
  readonly noData: string;
}

export const CHART_INK: ChartInk = {
  surface: '#ffffff',
  primary: '#191919',
  secondary: '#666666',
  grid: '#e7e7e7',
  axis: '#c2c2c2',
  noData: NO_DATA,
};

/** Chart chrome on the dark surface (reference palette, dark column): primary 15.3:1, secondary 6.4:1 on #191919. */
export const CHART_INK_DARK: ChartInk = {
  surface: '#191919',
  primary: '#efefef',
  secondary: '#9c9c9c',
  grid: '#303030',
  axis: '#474747',
  noData: NO_DATA_DARK,
};

/** The chart inks of a theme. */
export function chartInk(theme: ColorTheme = 'light'): ChartInk {
  return theme === 'dark' ? CHART_INK_DARK : CHART_INK;
}

/** The categorical colour of slot `index` (0-based, fixed order, never cycled: past the end, the last slot). */
export function categoricalColor(index: number, theme: ColorTheme = 'light'): string {
  const slots = theme === 'dark' ? CATEGORICAL_DARK : CATEGORICAL;
  return slots[Math.min(Math.max(Math.floor(index), 0), slots.length - 1)];
}

/**
 * Map chrome: the background without a basemap, the line between filled places (the surface colour, so places sit
 * apart), the outline of places without a fill, and the hatching of coverage gaps.
 */
export interface MapInk {
  readonly background: string;
  readonly separator: string;
  readonly line: string;
  readonly hatch: string;
}

export const MAP_INK: MapInk = {
  background: '#f4f6f8',
  separator: '#ffffff',
  line: '#3c4043',
  hatch: '#666666',
};

/** Map chrome on the dark surface: outlines 11.1:1 on the background, hatching 3.4:1 on the no-data grey. */
export const MAP_INK_DARK: MapInk = {
  background: '#121212',
  separator: '#191919',
  line: '#c4c7cf',
  hatch: '#bdbdbd',
};

/** The map chrome of a theme. */
export function mapInk(theme: ColorTheme = 'light'): MapInk {
  return theme === 'dark' ? MAP_INK_DARK : MAP_INK;
}

/**
 * Each light colour with its dark counterpart, parallel set by parallel set. Where one light colour sits in two sets
 * (the categorical orange is also the orange ramp's second step; the nature greens are rating steps) the scale comes
 * first, so a colour always has exactly one counterpart.
 */
const DARK_OF: ReadonlyMap<string, string> = (() => {
  const pairs = new Map<string, string>();
  const add = (light: readonly string[], dark: readonly string[]) =>
    light.forEach((c, i) => {
      if (!pairs.has(c)) {
        pairs.set(c, dark[i]);
      }
    });
  add(RATING, RATING_DARK);
  add(NATURE_GREENS, NATURE_GREENS_DARK);
  add(SEQUENTIAL_NEUTRAL, SEQUENTIAL_NEUTRAL_DARK);
  add(CATEGORICAL, CATEGORICAL_DARK);
  add([CATEGORY_OTHER], [CATEGORY_OTHER_DARK]);
  add([...OWN_COLOR_DARK.keys()], [...OWN_COLOR_DARK.values()]);
  add([NO_DATA], [NO_DATA_DARK]);
  add(
    [CHART_INK.primary, CHART_INK.secondary, CHART_INK.grid, CHART_INK.axis],
    [CHART_INK_DARK.primary, CHART_INK_DARK.secondary, CHART_INK_DARK.grid, CHART_INK_DARK.axis],
  );
  add(
    [MAP_INK.background, MAP_INK.separator, MAP_INK.line],
    [MAP_INK_DARK.background, MAP_INK_DARK.separator, MAP_INK_DARK.line],
  );
  return pairs;
})();

/**
 * A palette colour as it is drawn in `theme`: in dark, its dark counterpart (a lifted rating step, the dark
 * categorical slot, the dark ink); in light, and for any colour outside the palette, the colour itself. Scales and
 * pages keep working in light colours; the components that draw (map, legends, charts) call this.
 */
export function themedColor(color: string, theme: ColorTheme): string {
  return theme === 'dark' ? (DARK_OF.get(color.toLowerCase()) ?? color) : color;
}

/** Least contrast of an icon on its disc (WCAG 2.2, 1.4.11: graphics). */
const GLYPH_CONTRAST = 3;

/**
 * The ink of an icon on a disc of `color` (as drawn in `theme`): the theme's surface colour where it stands out enough,
 * else (yellow, light orange, teal on white) the other end of the inks.
 */
export function glyphInk(color: string, theme: ColorTheme = 'light'): string {
  const surface = mapInk(theme).separator;
  return contrast(color, surface) >= GLYPH_CONTRAST ? surface : chartInk(theme).primary;
}

/** The WCAG contrast ratio of two `#rrggbb` colours. */
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/**
 * The palette of a theme as CSS custom properties: `--lx-rating-0` … `--lx-rating-20`, `--lx-better`, `--lx-worse`,
 * `--lx-same`, `--lx-lower`, `--lx-no-data`. `--lx-better`/`--lx-worse`/`--lx-lower` colour marks next to words, so
 * they hold text contrast: on white 4.85, 6.23 and 5.22:1; on #191919 5.39, 5.04 and 7.84:1.
 */
export function paletteTokens(theme: ColorTheme = 'light'): Readonly<Record<string, string>> {
  return {
    ...Object.fromEntries(ratingScale(theme).map((c, i) => [`--lx-rating-${i}`, c])),
    '--lx-better': ratingColor(0.7, theme),
    '--lx-worse': ratingColor(-0.7, theme),
    '--lx-same': ratingColor(0, theme),
    // Text-safe ochre for "lower than" marks of an indicator without a better side.
    '--lx-lower': theme === 'dark' ? '#d4a72c' : '#8a6700',
    '--lx-no-data': noDataColor(theme),
  };
}

/**
 * Both themes' tokens in one set, each `light-dark(<light>, <dark>)`: set once on the document root at start-up, they
 * follow the page's `color-scheme` (the theme switch, and light when printing) with no script, so SCSS and TypeScript
 * share one source of colours.
 */
export function paletteStyleTokens(): Readonly<Record<string, string>> {
  const light = paletteTokens('light');
  const dark = paletteTokens('dark');
  return Object.fromEntries(
    Object.entries(light).map(([name, value]) => [name, `light-dark(${value}, ${dark[name]})`]),
  );
}
