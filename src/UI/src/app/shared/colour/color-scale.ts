import {
  Aggregation,
  CitedReference,
  IndicatorDirection,
  ValueCategory,
} from '../../interfaces/catalog';
import { classIndex, quantileBreaks } from '../analytics/stats';
import {
  ABOVE_SAME,
  aboveArm,
  categoryValueColor,
  CHART_INK,
  RATING_SAME,
  ratingArm,
  ratingColor,
  SEQUENTIAL,
  SEQUENTIAL_NEUTRAL,
} from '../../core/theme/palette';
import {
  hasNeutralColours,
  isCategorical,
  isSensitive,
  traitNotes,
  TraitsOf,
} from '../indicators/indicator-traits';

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
 * higher/lower, never better/worse (arrows). `burden`: a total of something bad (divorces, deaths; ADR-0097), read like
 * `above` in words and arrows, since a bigger place has more of it, but coloured the other way round: red above, green
 * below.
 */
export type ReferenceSense = 'better' | 'above' | 'burden';

/** How an indicator's values are compared with a reference ({@link ReferenceSense}); `above` without a better side. */
export function comparisonSense(
  indicator: Pick<ScaleIndicator, 'direction' | 'aggregation'>,
): ReferenceSense {
  if (!indicator.direction) {
    return 'above';
  }
  if (indicator.aggregation !== 'sum') {
    return 'better';
  }
  return indicator.direction === 'lower-is-better' ? 'burden' : 'above';
}

/** True when a comparison says higher/lower, never better/worse: then the verdict `better` means higher. */
export function saysHigherLower(sense: ReferenceSense | undefined): boolean {
  return sense === 'above' || sense === 'burden';
}

/** The value a {@link referenceScale} diverges around, e.g. the national value, and what to call it. */
export interface ScaleReference {
  readonly value: number;
  /** In a sentence: the reference place ("Romania") or "the average". */
  readonly label: string;
  /** Before the value in a legend: "Romania", "Average of the places shown"; the label when absent. */
  readonly heading?: string;
  /** For `above` and `burden`, always higher-is-better: the verdict `better` then means higher. */
  readonly direction: IndicatorDirection;
  /** Absent: `better`. */
  readonly sense?: ReferenceSense;
  /** Set when the reference is a cited target or limit (ADR-0057) instead of the country's value or the average. */
  readonly cited?: CitedComparison;
}

/**
 * A map coloured against a cited target or limit (ADR-0057): what to say and link with it. The national value is kept
 * in words beside it.
 */
export interface CitedComparison {
  /** The catalog's label, e.g. "EU-wide 2030 target". */
  readonly label: string;
  /** The act or document, linked to `url`. */
  readonly citation: string;
  readonly url: string;
  readonly inForceFrom?: number;
  /**
   * The period shown is before `inForceFrom` (owner rule, ADR-0057): the worse side is drawn in amber and orange,
   * never red.
   */
  readonly ahead: boolean;
  /** The country's value in the same period, when there is one, said in words. */
  readonly national?: { readonly value: number; readonly label: string };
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
  /** Places whose value is a share of a small group (ADR-0103): coloured as any other, never ranked or judged. */
  readonly smallGroups?: ReadonlySet<string>;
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
  /** A cited target or limit (ADR-0057); leave it out for a computed view (change, per inhabitant), whose unit differs. */
  readonly reference?: CitedReference;
} & Partial<TraitsOf>;

/** Places outside a scale's classes because their value is not a measurement ("none mapped in OpenStreetMap"). */
export interface CoverageGapStyle {
  readonly ids: ReadonlySet<string>;
  /** The flag's label from the catalog, e.g. "none mapped in OpenStreetMap". */
  readonly label: string;
}

/** The places a scale's values rank and judge nowhere: coverage gaps and small groups; undefined when none. */
export function unrankedIds(
  scale: Pick<ColorScale, 'gap' | 'smallGroups'> | null | undefined,
): ReadonlySet<string> | undefined {
  const gaps = scale?.gap?.ids;
  const small = scale?.smallGroups;
  return gaps && small ? new Set([...gaps, ...small]) : (gaps ?? small);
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

/** "Higher than Romania", "Lower than the average", "Same as Romania": an `above` or `burden` reference, which says no better or worse. */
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

/**
 * How a value compares with a reference, in the words its sense allows (better/worse or higher/lower). Against a cited
 * target it says where the value lies ("Below the EU-wide 2030 target"); the thumb icon says whether that is better.
 */
export function comparisonText(
  verdict: Verdict,
  reference: Pick<ScaleReference, 'label' | 'sense' | 'cited' | 'direction'>,
): string {
  if (reference.cited) {
    return citedText(verdict, reference.direction, reference.cited.label);
  }
  return saysHigherLower(reference.sense)
    ? aboveText(verdict, reference.label)
    : verdictText(verdict, reference.label);
}

/** "Above the EU-wide 2030 target", "Below …", "At …": where a value lies against a cited target or limit. */
export function citedText(verdict: Verdict, direction: IndicatorDirection, target: string): string {
  if (verdict === 'same') {
    return $localize`:A value equal to a cited target, e.g. "At the EU-wide 2030 target" (ADR-0057)@@references.colorScale.at:At the ${target}:target:`;
  }
  const higher = (verdict === 'better') === (direction === 'higher-is-better');
  return higher
    ? $localize`:A value higher than a cited target, e.g. "Above the EU-wide 2030 target" (ADR-0057)@@references.colorScale.above:Above the ${target}:target:`
    : $localize`:A value lower than a cited target, e.g. "Below the EU-wide 2030 target" (ADR-0057)@@references.colorScale.below:Below the ${target}:target:`;
}

/**
 * A comparison with the reference's value in brackets: "Better than Romania (69.0 %)"; against a cited target
 * "Below the EU-wide 2030 target (78 %), shown for comparison".
 */
export function comparisonWithValue(
  verdict: Verdict,
  reference: ScaleReference,
  format: (value: number) => string,
): string {
  const text = comparisonText(verdict, reference);
  const value = format(reference.value);
  return reference.cited
    ? $localize`:A comparison with a cited target and its value, e.g. "Below the EU-wide 2030 target (78 %), shown for comparison" (ADR-0057)@@references.colorScale.shownForComparison:${text}:comparison: (${value}:value:), shown for comparison`
    : `${text} (${value})`;
}

/** "Romania: 69.0 %": the country's value, kept in words beside a cited target; null without one. */
export function citedNationalText(
  reference: ScaleReference,
  format: (value: number) => string,
): string | null {
  const national = reference.cited?.national;
  return national ? `${national.label}: ${format(national.value)}` : null;
}

/** "Applies from 2030; short of it is shown in orange, not red.": said while a cited target is not yet in force. */
export function citedAheadText(reference: ScaleReference): string | null {
  const year = reference.cited?.ahead ? reference.cited.inForceFrom : undefined;
  return year === undefined
    ? null
    : $localize`:Note with a map coloured against a target that applies only from a later year (ADR-0057)@@references.colorScale.ahead:Applies from ${year}:year:; short of it is shown in orange, not red.`;
}

/**
 * The colour class of a comparison's icon (styles.scss): green for better or higher, red for worse, ochre for lower
 * (an indicator without a better side is never marked red); for a total of something bad, red for higher and green for
 * lower; none for "same".
 */
export function verdictClass(
  verdict: Verdict,
  sense: ReferenceSense | undefined,
  ahead = false,
): string {
  if (verdict === 'same') {
    return '';
  }
  if (sense === 'burden') {
    return verdict === 'better' ? 'lx-verdict-worse' : 'lx-verdict-better';
  }
  if (verdict === 'better') {
    return 'lx-verdict-better';
  }
  // Short of a target not yet in force (ADR-0057): ochre, never red.
  return sense === 'above' || ahead ? 'lx-verdict-lower' : 'lx-verdict-worse';
}

/** {@link verdictClass} of a comparison with `reference`, ochre for "worse" before a cited target is in force. */
export function referenceVerdictClass(verdict: Verdict, reference: ScaleReference): string {
  return verdictClass(verdict, reference.sense, reference.cited?.ahead ?? false);
}

/** The year of a period id ("2023", "2023-Q4", "2023-05"); undefined when it does not start with one. */
export function periodYear(period: string | undefined): number | undefined {
  const match = period ? /^(\d{4})/.exec(period) : null;
  return match ? Number(match[1]) : undefined;
}

/** The icon beside a comparison: thumbs for better/worse, arrows for higher/lower, none for "same". */
export function verdictIcon(
  verdict: Verdict,
  sense: ReferenceSense | undefined,
): 'thumb_up' | 'thumb_down' | 'arrow_upward' | 'arrow_downward' | null {
  if (verdict === 'same') {
    return null;
  }
  if (saysHigherLower(sense)) {
    return verdict === 'better' ? 'arrow_upward' : 'arrow_downward';
  }
  return verdict === 'better' ? 'thumb_up' : 'thumb_down';
}

export function mean(values: readonly number[]): number | undefined {
  return values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : undefined;
}

/**
 * The reference an indicator's values are coloured against (owner, 2026-12-03: every map red below, green above).
 * A cited target or limit comes first (ADR-0057): every level is coloured against it, the country's value kept in
 * words, and before its `inForceFrom` (compared with the year of `period`) the worse side is amber. Otherwise a rate
 * (aggregation `none`) is compared with the national value when there is one; a total (the national value would be
 * the sum of all places) or a rate without a national value, with the mean of the places shown. With a direction the
 * comparison says better/worse (lower-is-better flips the colours); without, higher/lower. A total of something bad
 * (`burden`, ADR-0097) says higher/lower with red above and green below.
 */
export function indicatorReference(
  values: readonly number[],
  indicator: ScaleIndicator,
  national: { readonly value: number | undefined; readonly label: string },
  period?: string,
): ScaleReference | undefined {
  // Identity, civic and categorical values are compared with nothing: no better/worse, no higher/lower (ADR-0048).
  if (hasNeutralColours(indicator) || isCategorical(indicator)) {
    return undefined;
  }
  const cited = indicator.reference;
  // The publisher allows a reference only with a direction and aggregation none; checked again here.
  if (cited && indicator.direction && indicator.aggregation !== 'sum') {
    const year = periodYear(period);
    return {
      value: cited.value,
      label: cited.label,
      // "EU-wide 2030 target" heads the legend; "ținta UE …" in Romanian starts lower-case in sentences.
      heading: cited.label.charAt(0).toUpperCase() + cited.label.slice(1),
      direction: indicator.direction,
      sense: 'better',
      cited: {
        label: cited.label,
        citation: cited.citation,
        url: cited.url,
        ...(cited.inForceFrom === undefined ? {} : { inForceFrom: cited.inForceFrom }),
        ahead: cited.inForceFrom !== undefined && year !== undefined && year < cited.inForceFrom,
        ...(national.value === undefined
          ? {}
          : { national: { value: national.value, label: national.label } }),
      },
    };
  }
  const sense = comparisonSense(indicator);
  const direction = (sense === 'better' && indicator.direction) || 'higher-is-better';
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
 * lower ones the yellows ({@link aboveArm}), never red; equal is a pale lime. For a total of something bad (`burden`)
 * higher values take the reds and lower ones the greens. Each side is split into up to `steps` quantile classes of that distance, so no threshold is
 * invented. Classes are listed best first.
 */
export const REFERENCE_STEPS = 4;

/**
 * The rating scale's positions short of a cited target that is not yet in force (owner rule, ADR-0057): amber, orange
 * and deep orange, nearest the target first; never the red nuances.
 */
const AHEAD_SHADES = [-0.1, -0.2, -0.3] as const;

/** `count` (1–3) amber and orange shades of the rating scale, nearest the reference first, the deepest last. */
export function aheadArm(count: number): string[] {
  const n = Math.max(1, Math.min(Math.floor(count), AHEAD_SHADES.length));
  return n === 1
    ? [ratingColor(AHEAD_SHADES[1])]
    : n === 2
      ? [ratingColor(AHEAD_SHADES[0]), ratingColor(AHEAD_SHADES[2])]
      : AHEAD_SHADES.map((t) => ratingColor(t));
}

export function referenceScale(
  values: readonly number[],
  reference: ScaleReference,
  steps: number = REFERENCE_STEPS,
): ColorScale {
  const ref = reference.value;
  // Without a better side: green above, yellow below, never red.
  const above = reference.sense === 'above';
  const sameColor = above ? ABOVE_SAME : RATING_SAME;
  const burden = reference.sense === 'burden';
  const higherIsBetter = reference.direction === 'higher-is-better';
  const arm = (verdict: 'better' | 'worse') => {
    const distances = values
      .filter((v) => verdictOf(v, ref, reference.direction) === verdict)
      .map((v) => Math.abs(v - ref));
    if (distances.length === 0) {
      return { breaks: [] as number[], colors: [] as string[], classes: [] as ColorClass[] };
    }
    // Short of a target not yet in force: at most AHEAD_SHADES.length amber and orange classes.
    const most =
      verdict === 'worse' && reference.cited?.ahead ? Math.min(steps, AHEAD_SHADES.length) : steps;
    const breaks = quantileBreaks(distances, Math.min(most, distances.length));
    const colors = above
      ? aboveArm(verdict === 'better' ? 'higher' : 'lower', breaks.length + 1)
      : verdict === 'worse' && reference.cited?.ahead
        ? aheadArm(breaks.length + 1)
        : ratingArm((verdict === 'better') === burden ? 'worse' : 'better', breaks.length + 1);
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
 * The scale for an indicator's map: green above / yellow below its reference ({@link indicatorReference}), better/worse
 * when it has a direction (red above / green below for a total of something bad); neutral quantiles only when there are no values.
 */
export function indicatorScale(
  values: readonly number[],
  indicator: ScaleIndicator | undefined,
  national: { readonly value: number | undefined; readonly label: string },
  period?: string,
): ColorScale {
  const notes = traitNotes(indicator);
  const withNotes = (scale: ColorScale): ColorScale =>
    notes.length > 0 ? { ...scale, notes } : scale;
  if (indicator?.categories && isCategorical(indicator)) {
    return withNotes(categoryScale(indicator.categories));
  }
  if (hasNeutralColours(indicator)) {
    return withNotes(sensitiveScale(values));
  }
  const reference = indicator && indicatorReference(values, indicator, national, period);
  const scale =
    reference && values.length > 0 ? referenceScale(values, reference) : quantileScale(values);
  // Crime and justice are coloured better or worse, but places are not ranked by them (ADR-0098).
  return withNotes(isSensitive(indicator) ? { ...scale, unranked: true } : scale);
}

/**
 * The colours of an identity or civic indicator (ADR-0048): magnitude in the neutral violet ramp, quantile classes, never the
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
  maxClasses: number = SEQUENTIAL.length,
  ramp: readonly string[] = SEQUENTIAL,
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
