import { classIndex, quantileBreaks } from '../../domain/analytics/stats';
import { CHART_INK, SEQUENTIAL_BLUE } from './palette';

export interface ColorClass {
  readonly color: string;
  readonly from: number;
  readonly to: number;
}

/** Quantile-classified sequential scale (choropleths, and overlay points coloured by a value). */
export interface ColorScale {
  readonly classes: readonly ColorClass[];
  readonly noDataColor: string;
  colorFor(value: number | undefined): string;
}

export function quantileScale(
  values: readonly number[],
  maxClasses: number = SEQUENTIAL_BLUE.length,
  ramp: readonly string[] = SEQUENTIAL_BLUE,
): ColorScale {
  if (values.length === 0) {
    return { classes: [], noDataColor: CHART_INK.noData, colorFor: () => CHART_INK.noData };
  }
  const breaks = quantileBreaks(values, Math.min(maxClasses, values.length));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const count = breaks.length + 1;
  // Spread the used classes across the full ramp so few classes still span light → dark.
  const colors = Array.from(
    { length: count },
    (_, i) =>
      ramp[count === 1 ? ramp.length - 1 : Math.round((i * (ramp.length - 1)) / (count - 1))],
  );
  const bounds = [min, ...breaks, max];
  const classes = colors.map((color, i) => ({ color, from: bounds[i], to: bounds[i + 1] }));

  return {
    classes,
    noDataColor: CHART_INK.noData,
    colorFor: (value) =>
      value === undefined ? CHART_INK.noData : colors[classIndex(value, breaks)],
  };
}
