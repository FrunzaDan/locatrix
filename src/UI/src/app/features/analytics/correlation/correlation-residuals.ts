import type { IndicatorDirection } from '../../../interfaces/catalog';
import type { ReadingPoint, ReadingScales } from './correlation-reading';
import {
  ABOVE_SAME,
  aboveArm,
  CHART_INK,
  RATING_SAME,
  ratingArm,
} from '../../../core/theme/palette';
import { LinearFit, standardDeviation } from '../../../shared/analytics/stats';

/**
 * "Above or below the trend" (wave 19, agent R): how far each place of a 2D correlation sits from the trend line the
 * chart draws, in the plotted values (log10 on a log axis) and standardised by the spread of all those distances.
 *
 * - The fit is the chart's own (`readCorrelation(...).fit`), so the map, the table and the line agree.
 * - Residual = Y − the trend's Y at the place's X, in plotted values; standardised = residual / SD of all residuals
 *   (the population SD, as the reading's ≥ 2 SD outliers use). On a log Y axis the expected Y in Y's units is
 *   10^(trend), and the residual is also given as a ratio (Y / expected − 1).
 * - Classes in SD units, symmetric around the line: within ±{@link RESIDUAL_BANDS}[0] is "close to the trend", then
 *   0.5–1, 1–2 and ≥ 2 SD on each side. They are the standardised scale's own units, not thresholds of a value.
 * - Colours (`palette.ts`): with a direction on Y, a place above the trend is better than the trend predicts when higher
 *   is better (rating greens), worse when lower is better (rating reds), and the other way below; without a direction
 *   the greens are above and the yellows below (`aboveArm`), never red, and the words are only above/below.
 * - Sensitive indicators (ADR-0048) are never coloured across all places: only the places the chart already names as at
 *   least 2 SD from the line (`named`) take a colour, every other place the "not named" class.
 */

/** Edges of the classes in standard deviations from the line: close, then 0.5–1, 1–2 and 2 or more. */
export const RESIDUAL_BANDS = [0.5, 1, 2] as const;

/** One place's distance from the trend. */
export interface PlaceResidual {
  readonly id: string;
  readonly name: string;
  /** The values as published or computed (never log10). */
  readonly x: number;
  readonly y: number;
  /** The trend's Y at the place's X, in Y's units. */
  readonly expected: number;
  /** Y − expected, in Y's units on a linear Y axis; on a log Y axis Y / expected − 1 (a ratio, 0.25 = 25 % above). */
  readonly difference: number;
  /** Distance from the line in plotted values divided by the SD of all distances (positive: above the line). */
  readonly sd: number;
}

export interface Residuals {
  readonly places: readonly PlaceResidual[];
  /** The SD of the distances in plotted values (log10 units on a log Y axis). */
  readonly spread: number;
  /** Y is on a log axis: `difference` is a ratio. */
  readonly ratio: boolean;
}

/**
 * The residuals of the points from the chart's trend. `points` carry the values as published (or computed); `scales`
 * says which axes are plotted as log10 (as the chart and `readCorrelation` do). Null for fewer than 3 points or when
 * every place is on the line (no spread to standardise by).
 */
export function residualsFromTrend(
  points: readonly ReadingPoint[],
  fit: LinearFit,
  scales: ReadingScales = {},
): Residuals | null {
  if (points.length < 3) {
    return null;
  }
  const logX = !!scales.logX;
  const logY = !!scales.logY;
  const plotted = points.map((p) => ({
    x: logX ? Math.log10(p.x) : p.x,
    y: logY ? Math.log10(p.y) : p.y,
  }));
  const trend = plotted.map((p) => fit.intercept + fit.slope * p.x);
  const raw = plotted.map((p, i) => p.y - trend[i]);
  const spread = standardDeviation(raw);
  if (!(spread > 0) || !Number.isFinite(spread)) {
    return null;
  }
  return {
    spread,
    ratio: logY,
    places: points.map((p, i) => {
      const expected = logY ? 10 ** trend[i] : trend[i];
      return {
        id: p.id,
        name: p.name,
        x: p.x,
        y: p.y,
        expected,
        difference: logY ? p.y / expected - 1 : p.y - expected,
        sd: raw[i] / spread,
      };
    }),
  };
}

/** Which side of the line a class is on; `close` within the first band, `unnamed` a sensitive place not named. */
export type ResidualSide = 'above' | 'below' | 'close' | 'unnamed';

/** What a class's colour means: better/worse than the trend predicts (Y has a direction), else above/below it. */
export type ResidualSense = 'better' | 'worse' | 'above' | 'below' | 'neutral';

/** One class of the residual map: its colour, side, SD range and what it means. */
export interface ResidualClass {
  readonly color: string;
  readonly side: ResidualSide;
  readonly sense: ResidualSense;
  /** SD range in absolute value: [from, to) with `to` Infinity for the last band; [0, 0.5) for close. */
  readonly from: number;
  readonly to: number;
  /** Sensitive data: a class of places the chart names as far from the line (only these are coloured). */
  readonly named?: boolean;
}

export interface ResidualScaleOptions {
  /** Y's direction; undefined when it has none (or an axis is identity or civic data, or Y is categorical). */
  readonly direction?: IndicatorDirection;
  /** Sensitive data (ADR-0048): only `named` places are coloured, one class per side. */
  readonly sensitive?: boolean;
  /** The places the chart names as far from the line (the reading's ≥ 2 SD outliers): used when `sensitive`. */
  readonly named?: ReadonlySet<string>;
}

/** The classes, from far above the line to far below, and the colour of each place. */
export interface ResidualScale {
  /** Above first (farthest first), then close / unnamed, then below (nearest first). Only classes with places. */
  readonly classes: readonly ResidualClass[];
  readonly noDataColor: string;
  /** The class of a place (undefined: no value, drawn grey). */
  classOf(place: PlaceResidual | undefined): ResidualClass | undefined;
}

/**
 * The colour classes of the residual map. Every class is computed from the places' SD distance; only classes with at
 * least one place are listed.
 */
export function residualScale(
  residuals: Residuals,
  options: ResidualScaleOptions = {},
): ResidualScale {
  const all = options.sensitive
    ? sensitiveClasses(options.direction)
    : bandClasses(options.direction);
  const classOf = (place: PlaceResidual | undefined): ResidualClass | undefined => {
    if (!place) {
      return undefined;
    }
    if (options.sensitive) {
      const named = options.named?.has(place.id) ?? false;
      const side: ResidualSide = !named ? 'unnamed' : place.sd > 0 ? 'above' : 'below';
      return all.find((c) => c.side === side);
    }
    const distance = Math.abs(place.sd);
    if (distance < RESIDUAL_BANDS[0]) {
      return all.find((c) => c.side === 'close');
    }
    const side = place.sd > 0 ? 'above' : 'below';
    return all.find((c) => c.side === side && distance >= c.from && distance < c.to);
  };
  const used = new Set(residuals.places.map((p) => classOf(p)));
  return {
    classes: all.filter((c) => used.has(c)),
    noDataColor: CHART_INK.noData,
    classOf,
  };
}

/** The SD bands of one side, nearest first: [0.5, 1), [1, 2), [2, ∞). */
function bands(): readonly (readonly [number, number])[] {
  const edges = [...RESIDUAL_BANDS, Infinity];
  return edges.slice(0, -1).map((from, i) => [from, edges[i + 1]] as const);
}

/** What each side means: with a direction better/worse (above is better when higher is better), else above/below. */
function sensesOf(direction: IndicatorDirection | undefined): {
  readonly above: ResidualSense;
  readonly below: ResidualSense;
} {
  if (!direction) {
    return { above: 'above', below: 'below' };
  }
  return direction === 'higher-is-better'
    ? { above: 'better', below: 'worse' }
    : { above: 'worse', below: 'better' };
}

function armOf(sense: ResidualSense, steps: number): string[] {
  return sense === 'better' || sense === 'worse'
    ? ratingArm(sense, steps)
    : aboveArm(sense === 'above' ? 'higher' : 'lower', steps);
}

function bandClasses(direction: IndicatorDirection | undefined): ResidualClass[] {
  const steps = bands();
  const { above: aboveSense, below: belowSense } = sensesOf(direction);
  const aboveColors = armOf(aboveSense, steps.length);
  const belowColors = armOf(belowSense, steps.length);
  const side = (s: 'above' | 'below', sense: ResidualSense, colors: string[]) =>
    steps.map(([from, to], i) => ({ color: colors[i], side: s, sense, from, to }));
  return [
    ...side('above', aboveSense, aboveColors).reverse(),
    {
      color: direction ? RATING_SAME : ABOVE_SAME,
      side: 'close',
      sense: 'neutral',
      from: 0,
      to: RESIDUAL_BANDS[0],
    },
    ...side('below', belowSense, belowColors),
  ];
}

/**
 * Sensitive data: named places above and below, the rest one pale class. Green above and ochre below without a direction;
 * for crime and justice red above and green below (ADR-0098).
 */
function sensitiveClasses(direction: IndicatorDirection | undefined): ResidualClass[] {
  const { above, below } = sensesOf(direction);
  const far = RESIDUAL_BANDS[RESIDUAL_BANDS.length - 1];
  return [
    {
      color: armOf(above, 1)[0],
      side: 'above',
      sense: above,
      from: far,
      to: Infinity,
      named: true,
    },
    { color: ABOVE_SAME, side: 'unnamed', sense: 'neutral', from: 0, to: Infinity },
    {
      color: armOf(below, 1)[0],
      side: 'below',
      sense: below,
      from: far,
      to: Infinity,
      named: true,
    },
  ];
}

/**
 * The rows of the table and the CSV: every place, farthest above first (ties keep the order of the points); for
 * sensitive data only the named places, alphabetical (never put in an order of their values, ADR-0048).
 */
export function residualRows(
  residuals: Residuals,
  options: {
    readonly sensitive?: boolean;
    readonly named?: ReadonlySet<string>;
    readonly locale?: string;
  } = {},
): PlaceResidual[] {
  if (options.sensitive) {
    return residuals.places
      .filter((p) => options.named?.has(p.id))
      .sort((a, b) => a.name.localeCompare(b.name, options.locale));
  }
  return [...residuals.places].sort((a, b) => b.sd - a.sd);
}
