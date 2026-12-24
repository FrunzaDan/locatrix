import { UntranslatedUnit, untranslatedUnit } from '../../core/data/catalog-text';
import { IndicatorDefinition, IndicatorDirection } from '../../interfaces/catalog';

/**
 * What an indicator's catalog fields allow (ADR-0048 sensitive data and category values, ADR-0046 money basis,
 * ADR-0041 band). Every page asks these helpers instead of testing ids, so a rule changes in one place. Phase 0 of
 * wave 15 gives the plain readings; agent S threads them through colours, ranks, movers and pickers.
 */
export type TraitsOf = Pick<
  IndicatorDefinition,
  'direction' | 'sensitivity' | 'categories' | 'partOf' | 'band' | 'moneyBasis'
>;

/** Identity, civic or justice data: no ranks, movers, KPIs or stand-outs, a fixed note. Colours: {@link hasNeutralColours}. */
export function isSensitive(indicator: TraitsOf | null | undefined): boolean {
  return indicator?.sensitivity !== undefined;
}

/** A categorical indicator: its values are codes shown by their labels (the mayor's party). */
export function isCategorical(indicator: TraitsOf | null | undefined): boolean {
  return (indicator?.categories?.length ?? 0) > 0;
}

/** Whether places may be ranked by the indicator at all (modelled ones follow ADR-0041 on top of this). */
export function isRanked(indicator: TraitsOf | null | undefined): boolean {
  return !!indicator && !isSensitive(indicator) && !isCategorical(indicator);
}

/**
 * An indicator of a rate or share: its unit a percentage or "per …" (per inhabitant, per 1,000 inhabitants, per km²).
 * Read from the published unit (`untranslatedUnit`): a translated one ("lei pe locuitor") says "per" in other words.
 */
export function isRate(indicator: Pick<IndicatorDefinition, 'unit'> & UntranslatedUnit): boolean {
  return /%|\bper\b|\//i.test(untranslatedUnit(indicator));
}

/** Whether colours may say better or worse: a direction, never on identity or civic data (ADR-0048, ADR-0098). */
export function hasBetterSide(indicator: TraitsOf | null | undefined): boolean {
  return !!indicator?.direction && (!isSensitive(indicator) || indicator.sensitivity === 'justice');
}

/** Sensitive data without a better side: drawn in the neutral violet. Crime and justice have one (ADR-0098). */
export function hasNeutralColours(indicator: TraitsOf | null | undefined): boolean {
  return isSensitive(indicator) && !hasBetterSide(indicator);
}

/**
 * The direction ranks follow (ADR-0097): an indicator's direction, except on a total. A total grows with the size of the
 * place, so its ranks stay "5th highest" and never say best or worst, even when its colours are red for more divorces.
 */
export function rankDirection(
  indicator: Partial<Pick<IndicatorDefinition, 'direction' | 'aggregation'>> | null | undefined,
): IndicatorDirection | undefined {
  return indicator?.aggregation === 'sum' ? undefined : indicator?.direction;
}

/** Both directions of an indicator that may say better or worse: for its colours, and for its ranks ({@link rankDirection}). */
export function sidesOf(indicator: IndicatorDefinition | null | undefined): {
  readonly direction?: IndicatorDirection;
  readonly ranksBy?: IndicatorDirection;
} {
  return hasBetterSide(indicator)
    ? { direction: indicator?.direction, ranksBy: rankDirection(indicator) }
    : {};
}

/** The label of a categorical value's code; null when the indicator is not categorical or the code is unknown. */
export function categoryLabel(
  indicator: TraitsOf | null | undefined,
  value: number | null | undefined,
): string | null {
  if (value === null || value === undefined || !isCategorical(indicator)) {
    return null;
  }
  return indicator?.categories?.find((c) => c.code === value)?.label ?? null;
}

/**
 * The fixed note of a sensitive indicator (ADR-0048), shown once wherever its values are; null when not sensitive.
 * Agent S may refine the wording (owner-approved meaning only).
 */
export function sensitivityNote(indicator: TraitsOf | null | undefined): string | null {
  switch (indicator?.sensitivity) {
    case 'identity':
      return $localize`:Note under values of census ethnicity, mother tongue or religion (sensitive data, ADR-0048)@@traits.note.identity:Self-declared at the census; shown as INS publishes it, not ranked.`;
    case 'civic':
      return $localize`:Note under values of election turnout or the mayor's party (sensitive data, ADR-0048)@@traits.note.civic:Election data; shown in neutral colours, not ranked.`;
    case 'justice':
      return $localize`:Note under crime and justice counts per county (sensitive data, ADR-0048)@@traits.note.justice:Counts recorded by the police and courts measure their activity, not how much crime there is. Not ranked.`;
    default:
      return null;
  }
}

/** What a money indicator's lei are, said with its values (ADR-0046); null when the indicator is not money. */
export function moneyBasisNote(indicator: TraitsOf | null | undefined): string | null {
  switch (indicator?.moneyBasis) {
    case 'allocated':
      return $localize`:Caveat next to money a programme allocated (ADR-0046)@@traits.money.allocated:Allocated over several years, not paid`;
    case 'contracted':
      return $localize`:Caveat next to the value of public procurement contracts (ADR-0046)@@traits.money.contracted:Contract value at signing, not payments`;
    case 'paid':
      return $localize`:Caveat next to money paid out by a programme (ADR-0046)@@traits.money.paid:Paid in the period`;
    case 'executed':
      return $localize`:Caveat next to local budget execution figures (ADR-0046)@@traits.money.executed:Budget execution in the period`;
    default:
      return null;
  }
}

/**
 * Justice counts move through stages (offences recorded, people investigated, indicted, convicted; ADR-0048): said with
 * every justice indicator's values, from its trait, never from a dataset id (owner question 9 of wave 16, assumed).
 */
export function justiceCaution(indicator: TraitsOf | null | undefined): string | null {
  return indicator?.sensitivity === 'justice'
    ? $localize`:Note with every crime and justice count, after the justice note (ADR-0048)@@notes.traits.justiceStages:An indictment is not a conviction.`
    : null;
}

/**
 * Money a programme allocated, contracted or paid (ADR-0046) says nothing about need or wrongdoing: said with its
 * values; null for budget execution and for indicators that are not money (owner question 9 of wave 16, assumed).
 */
export function programmeMoneyCaution(indicator: TraitsOf | null | undefined): string | null {
  switch (indicator?.moneyBasis) {
    case 'allocated':
    case 'contracted':
    case 'paid':
      return $localize`:Note with money a programme allocated, contracted or paid out (ADR-0046)@@notes.traits.programmeMoney:A programme's money is not a measure of need or of wrongdoing.`;
    default:
      return null;
  }
}

/** The indicators of a dataset that are parts of `totalId` (ADR-0048 full bars), in catalog order. */
export function partsOf<T extends Pick<IndicatorDefinition, 'id' | 'partOf'>>(
  indicators: readonly T[],
  totalId: string,
): T[] {
  return indicators.filter((i) => i.partOf === totalId);
}

/** One segment of a full bar (`lx-composition-bar`): a part's label and value; null when the source has none. */
export interface CompositionPart {
  readonly id: string;
  readonly label: string;
  readonly value: number | null;
}

/** `format` for an indicator's values, printing a categorical value's label instead of its code (ADR-0048). */
export function traitFormat(
  indicator: TraitsOf | null | undefined,
  format: (value: number) => string,
): (value: number) => string {
  if (!isCategorical(indicator)) {
    return format;
  }
  return (value) => categoryLabel(indicator, value) ?? format(value);
}

/**
 * The notes said once wherever an indicator's values are shown (a legend, a card, a CSV note row): the sensitivity note
 * (ADR-0048) with the justice caution, then the money basis (ADR-0046) with the programme-money caution, in that order;
 * empty for a plain indicator.
 */
export function traitNotes(indicator: TraitsOf | null | undefined): string[] {
  return [
    sensitivityNote(indicator),
    justiceCaution(indicator),
    moneyBasisNote(indicator),
    programmeMoneyCaution(indicator),
  ].filter((n): n is string => !!n);
}

/**
 * Whether an indicator may be a correlation axis (ADR-0048): categorical values are codes, not quantities. Band
 * bounds are never offered on their own ({@link isBandBound}).
 */
export function isAxisCandidate(indicator: TraitsOf | null | undefined): boolean {
  return !!indicator && !isCategorical(indicator);
}

/**
 * True when one indicator is `justice` and the other `civic` or `identity` (ADR-0048, "never combined"; identity ×
 * justice added 2026-12-06): such a pair is never offered in a correlation, a scene, a template or the links list, in
 * either order. Crime counts set against ethnicity, mother tongue or religion are the stigmatising ecological
 * correlation the owner ruled out.
 */
export function isForbiddenPair(
  a: TraitsOf | null | undefined,
  b: TraitsOf | null | undefined,
): boolean {
  const pair = [a?.sensitivity, b?.sensitivity];
  return pair.includes('justice') && (pair.includes('civic') || pair.includes('identity'));
}

/** Whether every pair of the indicators (two or three axes) may be shown together ({@link isForbiddenPair}). */
export function mayCombine(indicators: readonly (TraitsOf | null | undefined)[]): boolean {
  return indicators.every((a, i) => indicators.slice(i + 1).every((b) => !isForbiddenPair(a, b)));
}

/**
 * Whether `indicatorId` bounds another indicator of its dataset (ADR-0041 band amendment: the 10th or 90th
 * percentile): published like any indicator, but not offered in pickers on its own.
 */
export function isBandBound(
  indicators: readonly Pick<IndicatorDefinition, 'band'>[],
  indicatorId: string,
): boolean {
  return indicators.some((i) => i.band?.low === indicatorId || i.band?.high === indicatorId);
}

/** Whether a picker offers the indicator: every indicator except the bounds of a band ({@link isBandBound}). */
export function offeredInPickers(option: {
  readonly dataset: { readonly indicators: readonly Pick<IndicatorDefinition, 'band'>[] };
  readonly indicator: Pick<IndicatorDefinition, 'id'>;
}): boolean {
  return !isBandBound(option.dataset.indicators, option.indicator.id);
}

/**
 * "Shaded band: 10th–90th percentile of the models": how a band is said beside a chart (ADR-0041 amendment; never
 * called a confidence interval).
 */
export function bandNote(band: { readonly label: string }): string {
  const label = band.label;
  return $localize`:Note under a chart with a shaded band around its line; LABEL says what the band is, e.g. 10th–90th percentile of the models@@traits.band.note:Shaded band: ${label}:label:`;
}

/** One segment of a full bar with its share of the total (computed in the browser, ADR-0030). */
export interface CompositionSegment extends CompositionPart {
  /** value ÷ total × 100; null without a value or a total above 0. */
  readonly share: number | null;
  /** Where the segment starts and how wide it is, in % of the bar (the sum of the parts with a value). */
  readonly start: number;
  readonly width: number;
}

/**
 * The segments of a full bar (ADR-0048): every part in catalog order, none singled out. Widths are shares of the sum of
 * the parts drawn, so the bar is always full; the shares said in words are of the source's total (null when it has
 * none), which may differ from the sum when the source rounds or leaves a group out.
 */
export function compositionSegments(
  parts: readonly CompositionPart[],
  total: number | null,
): CompositionSegment[] {
  const sum = parts.reduce((s, p) => s + (p.value !== null && p.value > 0 ? p.value : 0), 0);
  let start = 0;
  return parts.map((p) => {
    const drawn = p.value !== null && p.value > 0 && sum > 0 ? (p.value / sum) * 100 : 0;
    const segment = {
      ...p,
      share: p.value !== null && total !== null && total > 0 ? (p.value / total) * 100 : null,
      start,
      width: drawn,
    };
    start += drawn;
    return segment;
  });
}
