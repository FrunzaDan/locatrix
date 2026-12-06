import { percentChange, percentChanges, PERCENT_CHANGE_FORMULA } from './computed-values';
import { splitCoverageGaps } from './coverage-gaps';
import { changeFlags, ValueFlag, valueFlag } from './flags';
import { formatNumber, formatPeriod, formatValue } from '../../core/i18n/format';
import { pluralCategory } from '../../core/i18n/locale';
import { ObservationIndex } from './observation-index';
import type {
  CsvInputColumn,
  ValueView,
  ViewContext,
  ViewedValues,
  ViewInputs,
  ViewNeed,
  ViewOption,
} from './value-view';

/**
 * The `change` branch of the value view (wave 11, agent W; ADR-0030 and its amendment): the % change of the main
 * indicator from the period `from` to the period shown, with `shared/analytics/computed-values.ts` (a base ≤ 0 or a missing end is
 * left out and counted; a coverage gap at either end too, ADR-0027; the flags of both ends, each with its period).
 * Marked "(computed)" everywhere. The colour reference is the country's change computed the same way
 * (`aggregation: 'none'`), else the average of the places shown.
 */
export type ChangeView = Extract<ValueView, { readonly kind: 'change' }>;

/** Decimals of a % change: one, as the correlation tabs show it. */
export const CHANGE_DECIMALS = 1;

/**
 * "Change since …", with the indicator's periods at the level before the shown one as choices (latest first); its view
 * starts from the latest of them. Null when the shown period is the indicator's first (nothing to compare with).
 */
export function changeOption(context: ViewContext): ViewOption | null {
  const earlier = context.periods.filter((p) => p < context.subject.period);
  if (earlier.length === 0) {
    return null;
  }
  return {
    kind: 'change',
    label: $localize`:Option of the values select, the % change of each place since a period chosen in a second select@@change.control.option:Change since …`,
    choiceLabel: $localize`:Label of the select of the earlier period a % change is computed from@@change.control.since:Since`,
    choices: earlier.map((p) => ({ value: p, label: formatPeriod(p) })),
    view: { kind: 'change', from: earlier[0] },
  };
}

/** The main dataset's `from` period (the main index holds only the shown period's year when published per year). */
export function changeNeeds(view: ChangeView, context: ViewContext): readonly ViewNeed[] {
  return view.from < context.subject.period
    ? [{ datasetId: context.subject.dataset.id, periods: [view.from] }]
    : [];
}

/**
 * The computed values; a string says why they cannot be computed here (shown in a notice, with the published values):
 * `from` is not before the shown period, its values are not loaded, or no place has a value in both periods.
 */
export function changeValues(view: ChangeView, inputs: ViewInputs): ViewedValues | string {
  const { dataset, indicator, period, placeIds, countryCode, index } = inputs;
  const { from } = view;
  const fromLabel = formatPeriod(from);
  const toLabel = formatPeriod(period);
  if (!(from < period)) {
    return $localize`:Why a change map cannot be shown; from and to are periods, e.g. 2024@@change.values.notBefore:A change is computed from an earlier period: ${fromLabel}:from: is not before ${toLabel}:to:.`;
  }
  const end = holding(dataset.id, period, index);
  const start = holding(dataset.id, from, index, inputs.extra.get(dataset.id));
  if (!end || !start) {
    return $localize`:Why a change map cannot be shown; from and to are periods, e.g. 2020 and 2024@@change.values.notLoaded:The values of ${fromLabel}:from: and ${toLabel}:to: could not both be loaded.`;
  }

  const split = (source: ObservationIndex, p: string) =>
    splitCoverageGaps(source.valuesAt(indicator.id, p, placeIds), source, dataset, indicator.id, p);
  const a = split(start, from);
  const b = split(end, period);
  const gaps = new Set([...a.gaps, ...b.gaps]);
  const changes = percentChanges(a.measured, b.measured, gaps);
  if (changes.values.size === 0) {
    return $localize`:Why a change map cannot be shown; from and to are periods, e.g. 2020 and 2024@@change.values.none:No place has a value above 0 in ${fromLabel}:from: and a value in ${toLabel}:to: to compute a % change from.`;
  }

  const flagAt = (source: ObservationIndex, id: string, p: string) =>
    valueFlag(dataset, source.flag(indicator.id, id, p));
  const isGap = (source: ObservationIndex, id: string, p: string) =>
    flagAt(source, id, p)?.coverageGap === true;
  const countryA = start.value(indicator.id, countryCode, from);
  const countryB = end.value(indicator.id, countryCode, period);
  const countryValue =
    countryA !== undefined &&
    countryB !== undefined &&
    !isGap(start, countryCode, from) &&
    !isGap(end, countryCode, period)
      ? (percentChange(countryA, countryB) ?? undefined)
      : undefined;

  const published = (value: number | undefined) =>
    formatValue(value, indicator.unit, indicator.decimals);
  const csvColumns: CsvInputColumn[] = [
    {
      header: `value_a (${from}, published)`,
      value: (id) => start.value(indicator.id, id, from) ?? null,
    },
    {
      header: `value_b (${period}, published)`,
      value: (id) => end.value(indicator.id, id, period) ?? null,
    },
  ];
  const left = {
    missing: placeCount(changes.missing),
    base: placeCount(changes.nonPositiveBase),
    gaps: placeCount(gaps.size),
  };
  const key = `${dataset.id}/${indicator.id}`;
  const notes = [
    $localize`:Note of a change map (CSV, image); key is dataset/indicator; formula is (b − a) / a × 100@@change.values.noteFormula:Computed by Locatrix from published values, not published by the source: % change of ${indicator.name}:indicator: (${key}:key:) from ${fromLabel}:from: (a) to ${toLabel}:to: (b) = ${PERCENT_CHANGE_FORMULA}:formula:.`,
    $localize`:Note of a change map (CSV, image), the places without a computed value and why; the counts are "1 place", "3 places"@@change.values.noteLeftOut:Left out: ${left.missing}:missing: with a value in only one of the two periods, ${left.base}:base: with a ${fromLabel}:from: value of 0 or below, ${left.gaps}:gaps: whose value in either period is a coverage gap (not a measured value).`,
    countryValue === undefined
      ? $localize`:Note of a change map (CSV, image), when the country has no % change to compare with@@change.values.noteReferenceAverage:Colours compare each place with the average % change of the places shown.`
      : $localize`:Note of a change map (CSV, image); change is the country’s % change, e.g. 3.2 %@@change.values.noteReference:Colours compare each place with the country’s % change, computed the same way from its published values: ${formatValue(countryValue, 'percent', CHANGE_DECIMALS)}:change:.`,
  ];

  return {
    view,
    unavailable: null,
    computed: true,
    value: (id) => changes.values.get(id),
    flag: (id) =>
      oneFlag(
        changeFlags(
          { period: fromLabel, flag: flagAt(start, id, from) },
          { period: toLabel, flag: flagAt(end, id, period) },
        ),
      ),
    values: () => changes.values,
    describe: (id) =>
      changes.values.has(id)
        ? $localize`:After a computed % change in a map tooltip or the place details, its two published inputs; a and b are values with their unit, from and to periods@@change.values.inputs:computed from ${published(start.value(indicator.id, id, from))}:a: in ${fromLabel}:from: and ${published(end.value(indicator.id, id, period))}:b: in ${toLabel}:to:`
        : null,
    countryValue,
    label: $localize`:Added to the legend title and the table header of a change map; from and to are periods@@change.values.label:% change ${fromLabel}:from:–${toLabel}:to: (computed)`,
    unit: 'percent',
    decimals: CHANGE_DECIMALS,
    aggregation: 'none',
    csvColumns,
    notes,
  };
}

/**
 * A count of places in the plural form of the language ("1 place", "3 places"; Romanian one / few / other, the last
 * with "de": 20 de locuri).
 */
export function placeCount(n: number): string {
  const text = formatNumber(n);
  switch (pluralCategory(n)) {
    case 'one':
      return $localize`:A count of places, plural form "one" (English and Romanian 1)@@change.values.placesOne:${text}:count: place`;
    case 'few':
      return $localize`:A count of places, plural form "few" (Romanian 0, 2–19, 101–119…; unused in English)@@change.values.placesFew:${text}:count: places`;
    default:
      return $localize`:A count of places, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@change.values.placesOther:${text}:count: places`;
  }
}

/** The first index that is the dataset's and holds `period`. */
function holding(
  datasetId: string,
  period: string,
  ...indexes: readonly (ObservationIndex | undefined)[]
): ObservationIndex | undefined {
  return indexes.find((i) => i?.datasetId === datasetId && i.holds(period));
}

/**
 * The flags of both ends as the one flag a table row shows: none, the one, or both joined ("p/e": "provisional, 2020;
 * estimated, 2024"), keeping a series break or a coverage gap of either end.
 */
export function oneFlag(flags: readonly ValueFlag[]): ValueFlag | null {
  if (flags.length <= 1) {
    return flags[0] ?? null;
  }
  return {
    code: flags.map((f) => f.code).join('/'),
    label: flags.map((f) => f.label).join('; '),
    described: flags.some((f) => f.described),
    ...(flags.some((f) => f.seriesBreak) ? { seriesBreak: true as const } : {}),
    ...(flags.some((f) => f.coverageGap) ? { coverageGap: true as const } : {}),
  };
}
