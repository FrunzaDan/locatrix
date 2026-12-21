import { BIVARIATE_ABOVE, BIVARIATE_BOTH_RATED, BIVARIATE_RATED } from '../../core/theme/palette';
import { hasBetterSide } from '../indicators/indicator-traits';
import { classIndex, quantileBreaks } from './stats';

/** Classes per variable in a bivariate map (3 × 3 = 9 colours). */
export const BIVARIATE_CLASSES = 3;

export interface BivariateClasses {
  /** Place id → cell index, `y * 3 + x` (0 = low/low, 8 = high/high). */
  readonly cells: ReadonlyMap<string, number>;
  /** Value ranges [from, to] of each class, low → high, for the legend. */
  readonly xRanges: readonly (readonly [number, number])[];
  readonly yRanges: readonly (readonly [number, number])[];
  /** Places with both values (the ones classified). */
  readonly count: number;
}

/**
 * Splits two variables into thirds (terciles) over the places that have both, and gives each place its cell of the
 * 3 × 3 grid. Places with only one of the values get no cell. Ties can leave a variable with fewer than 3 classes.
 */
export function bivariateClasses(
  x: ReadonlyMap<string, number>,
  y: ReadonlyMap<string, number>,
): BivariateClasses {
  const ids = [...x.keys()].filter((id) => y.has(id));
  const xs = ids.map((id) => x.get(id)!);
  const ys = ids.map((id) => y.get(id)!);
  const xBreaks = quantileBreaks(xs, BIVARIATE_CLASSES);
  const yBreaks = quantileBreaks(ys, BIVARIATE_CLASSES);
  const cells = new Map<string, number>();
  for (const id of ids) {
    cells.set(
      id,
      classIndex(y.get(id)!, yBreaks) * BIVARIATE_CLASSES + classIndex(x.get(id)!, xBreaks),
    );
  }
  return { cells, xRanges: ranges(xs, xBreaks), yRanges: ranges(ys, yBreaks), count: ids.length };
}

const THIRDS = [
  $localize`:A place's class of one variable on a bivariate map (its lowest third of values)@@maps.bivariate.lowThird:low third`,
  $localize`:A place's class of one variable on a bivariate map (its middle third of values)@@maps.bivariate.middleThird:middle third`,
  $localize`:A place's class of one variable on a bivariate map (its highest third of values)@@maps.bivariate.highThird:high third`,
];
/** The same classes in one word each, for the short form. */
const THIRDS_SHORT = [
  $localize`:One-word class of a variable on a bivariate map, as in 'high / low'@@maps.bivariate.low:low`,
  $localize`:One-word class of a variable on a bivariate map, as in 'high / middle'@@maps.bivariate.middle:middle`,
  $localize`:One-word class of a variable on a bivariate map, as in 'high / low'@@maps.bivariate.high:high`,
];

/** A bivariate cell in two words, first indicator first: "high / low". */
export function bivariateCellShort(cell: number): string {
  return `${THIRDS_SHORT[cell % BIVARIATE_CLASSES]} / ${THIRDS_SHORT[Math.floor(cell / BIVARIATE_CLASSES)]}`;
}

/** What a bivariate cell's colour says, in words: "Population: high third; GDP: low third". */
export function bivariateCellText(cell: number, xLabel: string, yLabel: string): string {
  const x = THIRDS[cell % BIVARIATE_CLASSES];
  const y = THIRDS[Math.floor(cell / BIVARIATE_CLASSES)];
  return `${xLabel}: ${x}; ${yLabel}: ${y}`;
}

type Rated = Parameters<typeof hasBetterSide>[0];

/**
 * The colour of each cell (index `y * 3 + x`) in the app's one scheme (ADR-0015): red only where an indicator has a
 * worse side, else yellow (low) to green (high). The first indicator gives the hue and the second makes it darker,
 * unless only the second has a better side: then it gives the hue. See {@link bivariateColorText} for the words.
 */
export function bivariateColors(x: Rated, y: Rated): readonly string[] {
  const xRated = hasBetterSide(x);
  const yRated = hasBetterSide(y);
  const last = BIVARIATE_CLASSES - 1;
  /** A third counted from worse to better (from low to high without a better side). */
  const better = (third: number, indicator: Rated) =>
    hasBetterSide(indicator) && indicator?.direction === 'lower-is-better' ? last - third : third;
  return Array.from({ length: BIVARIATE_CLASSES ** 2 }, (_, cell) => {
    const xThird = better(cell % BIVARIATE_CLASSES, x);
    const yThird = better(Math.floor(cell / BIVARIATE_CLASSES), y);
    if (xRated && yRated) {
      return BIVARIATE_BOTH_RATED[yThird * BIVARIATE_CLASSES + xThird];
    }
    if (yRated) {
      return BIVARIATE_RATED[xThird * BIVARIATE_CLASSES + yThird];
    }
    return (xRated ? BIVARIATE_RATED : BIVARIATE_ABOVE)[yThird * BIVARIATE_CLASSES + xThird];
  });
}

/** What the colours of {@link bivariateColors} say, in words (the legend). */
export function bivariateColorText(x: Rated, y: Rated): string {
  if (hasBetterSide(x) && hasBetterSide(y)) {
    return $localize`:Under the legend of a map of two indicators that both have a better side@@maps.bivariate.bothRated:Dark red: both are worse. Dark green: both are better. Orange or ochre: one is better, the other worse.`;
  }
  if (hasBetterSide(x)) {
    return $localize`:Under the legend of a map of two indicators, only the first has a better side@@maps.bivariate.firstRated:Red to green: the first indicator, from worse to better. Darker: the second is higher.`;
  }
  if (hasBetterSide(y)) {
    return $localize`:Under the legend of a map of two indicators, only the second has a better side@@maps.bivariate.secondRated:Red to green: the second indicator, from worse to better. Darker: the first is higher.`;
  }
  return $localize`:Under the legend of a map of two indicators, neither has a better side@@maps.bivariate.above:Yellow to green: the first indicator, from low to high. Darker: the second is higher.`;
}

function ranges(values: readonly number[], breaks: readonly number[]): [number, number][] {
  if (values.length === 0) {
    return [];
  }
  const bounds = [Math.min(...values), ...breaks, Math.max(...values)];
  return bounds.slice(0, -1).map((from, i) => [from, bounds[i + 1]]);
}
