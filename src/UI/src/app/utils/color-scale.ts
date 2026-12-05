import { Aggregation, IndicatorDirection, ValueCategory } from '../interfaces/catalog';
import { classIndex, quantileBreaks } from './stats';
import {
  ABOVE_SAME,
  aboveArm,
  categoryValueColor,
  CHART_INK,
  RATING_SAME,
  ratingArm,
  SEQUENTIAL_BLUE,
  SEQUENTIAL_NEUTRAL,
} from './palette';
import { isCategorical, isSensitive, traitNotes, TraitsOf } from './indicator-traits';

/** How a value compares with a reference, given which side is better. */
export type Verdict = 'better' | 'worse' | 'same';

export interface ColorClass {
  readonly color: string;
  readonly from: number;
  readonly to: number;
  /** Set on the classes of a {@link referenceScale}. */
  readonly verdict?: Verdict;
  /** Set on the classes of a {@link categoryScale}: the value's label, printed instead of `from`–`to`. */
  readonly label?: string;
}

/**
 * What a comparison with a reference says. `better`: the indicator has a direction (better/worse, thumbs). `above`: it
 * has none, so the colours only place a value above (green) or below (red) the reference and the words say
 * higher/lower, never better/worse (arrows).
 */
export type ReferenceSense = 'better' | 'above';

/** The value a {@link referenceScale} diverges around, e.g. the national value, and what to call it. */
export interface ScaleReference {
  readonly value: number;
  /** In a sentence: the reference place ("Romania") or "the average". */
  readonly label: string;
  /** Before the value in a legend: "Romania", "Average of the places shown"; the label when absent. */
  readonly heading?: string;
  /** For `above`, always higher-is-better: higher values take the green side. */
  readonly direction: IndicatorDirection;
  /** Absent: `better`. */
  readonly sense?: ReferenceSense;
}

/** The reference of a total (or of an indicator without a national value): the mean of the places shown. */
export const AVERAGE_LABEL = $localize`:The mean of the places on a map, used in sentences such as "Higher than the average"@@core.colorScale.average:the average`;
export const AVERAGE_HEADING = $localize`:Legend line before the mean of the places on a map, followed by the mean of those places@@core.colorScale.averageHeading:Average of the places shown`;

/** Quantile-classified sequential scale (choropleths, and overlay points coloured by a value). */
export interface ColorScale {
  readonly classes: readonly ColorClass[];
  readonly noDataColor: string;
  colorFor(value: number | undefined): string;
  /** Set when the colours say better or worse than a reference. */
  readonly reference?: ScaleReference;
  /** Places whose value is a coverage gap, left out of the classes and drawn hatched (ADR-0027). */
  readonly gap?: CoverageGapStyle;
  /**
   * Set when places may not be ranked by the values (ADR-0048: sensitive or categorical): the distribution strip says
   * no position ("higher than 80 % of …") and no page orders places by them.
   */
  readonly unranked?: boolean;
  /** Set for a categorical indicator: one class per value, in the catalog's code order, each with its label. */
  readonly categorical?: boolean;
  /** Said once with the legend (ADR-0048 sensitivity note, ADR-0046 money basis); absent when none. */
  readonly notes?: readonly string[];
}

/** The fields of an indicator a map's colours depend on. */
export type ScaleIndicator = {
  readonly direction?: IndicatorDirection;
  readonly aggregation?: Aggregation;
} & Partial<TraitsOf>;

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

/** "Higher than Romania", "Lower than the average", "Same as Romania": an `above` reference, which says no better or worse. */
export function aboveText(verdict: Verdict, referenceLabel: string): string {
  switch (verdict) {
    case 'same':
      return verdictText('same', referenceLabel);
    case 'better':
      return $localize`:A value higher than a reference (a place's value or the average), e.g. "Higher than Romania" or "Higher than the average"@@core.colorScale.higher:Higher than ${referenceLabel}:reference:`;
    default:
      return $localize`:A value lower than a reference (a place's value or the average), e.g. "Lower than Romania" or "Lower than the average"@@core.colorScale.lower:Lower than ${referenceLabel}:reference:`;
  }
}

/** How a value compares with a reference, in the words its sense allows (better/worse or higher/lower). */
export function comparisonText(
  verdict: Verdict,
  reference: Pick<ScaleReference, 'label' | 'sense'>,
): string {
  return reference.sense === 'above'
    ? aboveText(verdict, reference.label)
    : verdictText(verdict, reference.label);
}

/**
 * The colour class of a comparison's icon (styles.scss): green for better or higher, red for worse, ochre for lower
 * (an indicator without a better side is never marked red); none for "same".
 */
export function verdictClass(verdict: Verdict, sense: ReferenceSense | undefined): string {
  if (verdict === 'same') {
    return '';
  }
  if (verdict === 'better') {
    return 'lx-verdict-better';
  }
  return sense === 'above' ? 'lx-verdict-lower' : 'lx-verdict-worse';
}

/** The icon beside a comparison: thumbs for better/worse, arrows for higher/lower, none for "same". */
export function verdictIcon(
  verdict: Verdict,
  sense: ReferenceSense | undefined,
): 'thumb_up' | 'thumb_down' | 'arrow_upward' | 'arrow_downward' | null {
  if (verdict === 'same') {
    return null;
  }
  if (sense === 'above') {
    return verdict === 'better' ? 'arrow_upward' : 'arrow_downward';
  }
  return verdict === 'better' ? 'thumb_up' : 'thumb_down';
}

export function mean(values: readonly number[]): number | undefined {
  return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : undefined;
}

/**
 * The reference an indicator's values are coloured against (owner, 2026-12-03: every map red below, green above).
 * A rate (aggregation `none`) is compared with the national value when there is one; a total (the national value
 * would be the sum of all places) or a rate without a national value, with the mean of the places shown. With a
 * direction the comparison says better/worse (lower-is-better flips the colours); without, higher/lower.
 */
export function indicatorReference(
  values: readonly number[],
  indicator: ScaleIndicator,
  national: { readonly value: number | undefined; readonly label: string },
): ScaleReference | undefined {
  // Sensitive and categorical values are compared with nothing: no better/worse, no higher/lower (ADR-0048).
  if (isSensitive(indicator) || isCategorical(indicator)) {
    return undefined;
  }
  const sense: ReferenceSense = indicator.direction ? 'better' : 'above';
  const direction = indicator.direction ?? 'higher-is-better';
  if (indicator.aggregation !== 'sum' && national.value !== undefined) {
    return { value: national.value, label: national.label, direction, sense };
  }
  const average = mean(values);
  return average === undefined
    ? undefined
    : { value: average, label: AVERAGE_LABEL, heading: AVERAGE_HEADING, direction, sense };
}

/**
 * Colours that say better or worse than a reference (ADR-0015): values on the better side take the green side of the
 * rating scale, values on the worse side the red side, darker with the distance from the reference; a value equal to it
 * is the neutral yellow. For a reference without a better side (`sense: 'above'`) higher values take the greens and
 * lower ones the yellows ({@link aboveArm}), never red; equal is a pale lime. Each side is split into up to `steps` quantile classes of that distance, so no threshold is
 * invented. Classes are listed best first.
 */
export const REFERENCE_STEPS = 4;

export function referenceScale(
  values: readonly number[],
  reference: ScaleReference,
  steps: number = REFERENCE_STEPS,
): ColorScale {
  const ref = reference.value;
  // Without a better side: green above, yellow below, never red.
  const above = reference.sense === 'above';
  const sameColor = above ? ABOVE_SAME : RATING_SAME;
  const higherIsBetter = reference.direction === 'higher-is-better';
  const arm = (verdict: 'better' | 'worse') => {
    const distances = values
      .filter((v) => verdictOf(v, ref, reference.direction) === verdict)
      .map((v) => Math.abs(v - ref));
    if (distances.length === 0) {
      return { breaks: [] as number[], colors: [] as string[], classes: [] as ColorClass[] };
    }
    const breaks = quantileBreaks(distances, Math.min(steps, distances.length));
    const colors = above
      ? aboveArm(verdict === 'better' ? 'higher' : 'lower', breaks.length + 1)
      : ratingArm(verdict, breaks.length + 1);
    const bounds = [Math.min(...distances), ...breaks, Math.max(...distances)];
    // Distance → value: the better side lies above the reference when higher is better.
    const upper = (verdict === 'better') === higherIsBetter;
    const classes = colors.map((color, i) => {
      const [near, far] = [bounds[i], bounds[i + 1]];
      return upper
        ? { color, from: ref + near, to: ref + far, verdict }
        : { color, from: ref - far, to: ref - near, verdict };
    });
    return { breaks, colors, classes };
  };
  const better = arm('better');
  const worse = arm('worse');
  const same = values.some((v) => v === ref)
    ? [{ color: sameColor, from: ref, to: ref, verdict: 'same' as const }]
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
        return sameColor;
      }
      const a = verdict === 'better' ? better : worse;
      return a.colors[classIndex(Math.abs(value - ref), a.breaks)] ?? CHART_INK.noData;
    },
  };
}

/**
 * The scale for an indicator's map: green above / red below its reference ({@link indicatorReference}), better/worse
 * when it has a direction; neutral quantiles only when there are no values.
 */
export function indicatorScale(
  values: readonly number[],
  indicator: ScaleIndicator | undefined,
  national: { readonly value: number | undefined; readonly label: string },
): ColorScale {
  const notes = traitNotes(indicator);
  const withNotes = (scale: ColorScale): ColorScale =>
    notes.length > 0 ? { ...scale, notes } : scale;
  if (indicator?.categories && isCategorical(indicator)) {
    return withNotes(categoryScale(indicator.categories));
  }
  if (isSensitive(indicator)) {
    return withNotes(sensitiveScale(values));
  }
  const reference = indicator && indicatorReference(values, indicator, national);
  return withNotes(
    reference && values.length > 0 ? referenceScale(values, reference) : quantileScale(values),
  );
}

/**
 * The colours of a sensitive indicator (ADR-0048): magnitude in the neutral violet ramp, quantile classes, never the
 * rating scale's better/worse colours even when a reference value exists; unranked.
 */
export function sensitiveScale(values: readonly number[]): ColorScale {
  return {
    ...quantileScale(values, SEQUENTIAL_NEUTRAL.length, SEQUENTIAL_NEUTRAL),
    unranked: true,
  };
}

/**
 * The colours of a categorical indicator (ADR-0048): one class per value in the catalog's code order, each its own
 * colour when the catalog gives one (the main parties), otherwise the next {@link categoryValueColor}, and its label;
 * a code the catalog does not list is drawn as no data. Unranked.
 */
export function categoryScale(categories: readonly ValueCategory[]): ColorScale {
  const besideOwn = categories.some((c) => c.color);
  let slot = 0;
  const classes: ColorClass[] = categories.map((c) => ({
    color: c.color?.toLowerCase() ?? categoryValueColor(slot++, 'light', besideOwn),
    from: c.code,
    to: c.code,
    label: c.label,
  }));
  const byCode = new Map(classes.map((c) => [c.from, c.color] as const));
  return {
    classes,
    noDataColor: CHART_INK.noData,
    colorFor: (value) =>
      value === undefined ? CHART_INK.noData : (byCode.get(value) ?? CHART_INK.noData),
    unranked: true,
    categorical: true,
  };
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
