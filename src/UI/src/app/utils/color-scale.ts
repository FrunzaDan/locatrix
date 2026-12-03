import { IndicatorDirection } from '../interfaces/catalog';
import { classIndex, quantileBreaks } from './stats';
import { CHART_INK, DIVERGING, SEQUENTIAL_BLUE } from './palette';

/** How a value compares with a reference, given which side is better. */
export type Verdict = 'better' | 'worse' | 'same';

export interface ColorClass {
  readonly color: string;
  readonly from: number;
  readonly to: number;
  /** Set on the classes of a {@link referenceScale}. */
  readonly verdict?: Verdict;
}

/** The value a {@link referenceScale} diverges around, e.g. the national value, and what to call it. */
export interface ScaleReference {
  readonly value: number;
  /** Name of the reference place, e.g. "Romania". */
  readonly label: string;
  readonly direction: IndicatorDirection;
}

/** Quantile-classified sequential scale (choropleths, and overlay points coloured by a value). */
export interface ColorScale {
  readonly classes: readonly ColorClass[];
  readonly noDataColor: string;
  colorFor(value: number | undefined): string;
  /** Set when the colours say better or worse than a reference. */
  readonly reference?: ScaleReference;
  /** Places whose value is a coverage gap, left out of the classes and drawn hatched (ADR-0027). */
  readonly gap?: CoverageGapStyle;
}

/** Places outside a scale's classes because their value is not a measurement ("none mapped in OpenStreetMap"). */
export interface CoverageGapStyle {
  readonly ids: ReadonlySet<string>;
  /** The flag's label from the catalog, e.g. "none mapped in OpenStreetMap". */
  readonly label: string;
}

export function verdictOf(
  value: number,
  reference: number,
  direction: IndicatorDirection,
): Verdict {
  if (value === reference) {
    return 'same';
  }
  return value > reference === (direction === 'higher-is-better') ? 'better' : 'worse';
}

/** "Better than Romania", "Worse than Romania", "Same as Romania". */
export function verdictText(verdict: Verdict, referenceLabel: string): string {
  switch (verdict) {
    case 'same':
      return $localize`:A value equal to a reference place's value, e.g. "Same as Romania"@@core.colorScale.same:Same as ${referenceLabel}:reference:`;
    case 'better':
      return $localize`:A value better than a reference place's value, e.g. "Better than Romania"@@core.colorScale.better:Better than ${referenceLabel}:reference:`;
    default:
      return $localize`:A value worse than a reference place's value, e.g. "Worse than Romania"@@core.colorScale.worse:Worse than ${referenceLabel}:reference:`;
  }
}

/**
 * Colours that say better or worse than a reference (ADR-0015): values on the better side take the blue arm, values
 * on the worse side the red arm, darker with the distance from the reference. Each arm is split into up to `steps`
 * quantile classes of that distance, so no threshold is invented. Classes are listed best first.
 */
export function referenceScale(
  values: readonly number[],
  reference: ScaleReference,
  steps: number = DIVERGING.better.length,
): ColorScale {
  const ref = reference.value;
  const higherIsBetter = reference.direction === 'higher-is-better';
  const arm = (verdict: 'better' | 'worse') => {
    const ramp = DIVERGING[verdict];
    const distances = values
      .filter((v) => verdictOf(v, ref, reference.direction) === verdict)
      .map((v) => Math.abs(v - ref));
    if (distances.length === 0) {
      return { breaks: [] as number[], colors: [] as string[], classes: [] as ColorClass[] };
    }
    const breaks = quantileBreaks(distances, Math.min(steps, distances.length));
    const count = breaks.length + 1;
    const colors = Array.from(
      { length: count },
      (_, i) =>
        ramp[count === 1 ? ramp.length - 1 : Math.round((i * (ramp.length - 1)) / (count - 1))],
    );
    const bounds = [Math.min(...distances), ...breaks, Math.max(...distances)];
    // Distance → value: the better side lies above the reference when higher is better.
    const above = (verdict === 'better') === higherIsBetter;
    const classes = colors.map((color, i) => {
      const [near, far] = [bounds[i], bounds[i + 1]];
      return above
        ? { color, from: ref + near, to: ref + far, verdict }
        : { color, from: ref - far, to: ref - near, verdict };
    });
    return { breaks, colors, classes };
  };
  const better = arm('better');
  const worse = arm('worse');
  const same = values.some((v) => v === ref)
    ? [{ color: DIVERGING.same, from: ref, to: ref, verdict: 'same' as const }]
    : [];

  return {
    classes: [...better.classes.slice().reverse(), ...same, ...worse.classes],
    noDataColor: CHART_INK.noData,
    reference,
    colorFor: (value) => {
      if (value === undefined) {
        return CHART_INK.noData;
      }
      const verdict = verdictOf(value, ref, reference.direction);
      if (verdict === 'same') {
        return DIVERGING.same;
      }
      const a = verdict === 'better' ? better : worse;
      return a.colors[classIndex(Math.abs(value - ref), a.breaks)] ?? CHART_INK.noData;
    },
  };
}

/**
 * The scale for an indicator's map: better/worse around the reference when the indicator has a direction and the
 * reference exists for the period, otherwise neutral quantiles.
 */
export function indicatorScale(
  values: readonly number[],
  direction: IndicatorDirection | undefined,
  reference: { readonly value: number | undefined; readonly label: string },
): ColorScale {
  return direction && reference.value !== undefined && values.length > 0
    ? referenceScale(values, { value: reference.value, label: reference.label, direction })
    : quantileScale(values);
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
