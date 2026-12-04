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

function ranges(values: readonly number[], breaks: readonly number[]): [number, number][] {
  if (values.length === 0) {
    return [];
  }
  const bounds = [Math.min(...values), ...breaks, Math.max(...values)];
  return bounds.slice(0, -1).map((from, i) => [from, bounds[i + 1]]);
}
