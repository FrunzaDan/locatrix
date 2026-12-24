import { percentChange, percentChanges, PERCENT_CHANGE_FORMULA } from './computed-values';
import { splitCoverageGaps } from './coverage-gaps';
import { explainedTogether, ValueFlag, valueFlag } from './flags';
import { formatNumber, formatPeriod, formatValue } from '../../core/i18n/format';
import { pluralCategory } from '../../core/i18n/locale';
import { ObservationIndex } from './observation-index';
import {
  breaksInSpan,
  ChangeBreak,
  changeBreak,
  flagsOfChange,
  SpanBreaks,
  spanHeld,
  spanPeriods,
} from './series-breaks';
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
 * left out and counted; a coverage gap at either end too, ADR-0027, and a change across a break in the series, ADR-0106;
 * the flags of both ends, each with its period).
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

/**
 * The main dataset's `from` period (the main index holds only the shown period's year when published per year), and of a
 * dataset with breaks in its series the periods up to the one shown (`spanPeriods`).
 */
export function changeNeeds(
  view: Extract<ValueView, { readonly from: string }>,
  context: ViewContext,
): readonly ViewNeed[] {
  const { dataset, period } = context.subject;
  return view.from < period
    ? [
        {
          datasetId: dataset.id,
          periods: spanPeriods(dataset, context.periods, view.from, period).filter(
            (p) => p !== period,
          ),
        },
      ]
    : [];
}

/**
 * The computed values; a string says why they cannot be computed here (shown in a notice, with the published values):
 * `from` is not before the shown period, its values are not loaded, or no place has a value in both periods. A
 * `ChangeBreak` says that every change crosses a break in the series.
 */
export function changeValues(
  view: ChangeView,
  inputs: ViewInputs,
): ViewedValues | string | ChangeBreak {
  const { dataset, indicator, period, placeIds, countryCode, index } = inputs;
  const { from } = view;
  const fromLabel = formatPeriod(from);
  const toLabel = formatPeriod(period);
  if (!(from < period)) {
    return $localize`:Why a change map cannot be shown; from and to are periods, e.g. 2024@@change.values.notBefore:A change is computed from an earlier period: ${fromLabel}:from: is not before ${toLabel}:to:.`;
  }
  const end = holding(dataset.id, period, index);
  const start = holding(dataset.id, from, index, inputs.extra.get(dataset.id));
  const span = [start, end];
  if (!end || !start || !spanHeld(span, dataset, inputs.context.periods, from, period)) {
    return $localize`:Why a change map cannot be shown; from and to are periods, e.g. 2020 and 2024@@change.values.notLoaded:The values of ${fromLabel}:from: and ${toLabel}:to: could not both be loaded.`;
  }

  const split = (source: ObservationIndex, p: string) =>
    splitCoverageGaps(source.valuesAt(indicator.id, p, placeIds), source, dataset, indicator.id, p);
  const a = split(start, from);
  const b = split(end, period);
  const gaps = new Set([...a.gaps, ...b.gaps]);
  const crossed = breaksInSpan(span, dataset, indicator.id, from, period, placeIds);
  const broken = brokenPlaces(a.measured, b.measured, crossed);
  const changes = percentChanges(a.measured, b.measured, new Set([...gaps, ...broken]));
  if (changes.values.size === 0) {
    if (broken.size > 0) {
      return changeBreak(crossed.breaks, from, period);
    }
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
    !isGap(end, countryCode, period) &&
    !breaksInSpan(span, dataset, indicator.id, from, period, [countryCode]).of(countryCode)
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
  const partial = broken.size > 0 ? changeBreak(crossed.breaks, from, period) : null;
  const key = `${dataset.id}/${indicator.id}`;
  const notes = [
    $localize`:Note of a change map (CSV, image); key is dataset/indicator; formula is (b − a) / a × 100@@change.values.noteFormula:Computed by Clar from published values, not published by the source: % change of ${indicator.name}:indicator: (${key}:key:) from ${fromLabel}:from: (a) to ${toLabel}:to: (b) = ${PERCENT_CHANGE_FORMULA}:formula:.`,
    $localize`:Note of a change map (CSV, image), the places without a computed value and why; the counts are "1 place", "3 places"@@change.values.noteLeftOut:Left out: ${left.missing}:missing: with a value in only one of the two periods, ${left.base}:base: with a ${fromLabel}:from: value of 0 or below, ${left.gaps}:gaps: whose value in either period is a coverage gap (not a measured value).`,
    countryValue === undefined
      ? $localize`:Note of a change map (CSV, image), when the country has no % change to compare with@@change.values.noteReferenceAverage:Colours compare each place with the average % change of the places shown.`
      : $localize`:Note of a change map (CSV, image); change is the country’s % change, e.g. 3.2 %@@change.values.noteReference:Colours compare each place with the country’s % change, computed the same way from its published values: ${formatValue(countryValue, 'percent', CHANGE_DECIMALS)}:change:.`,
    ...(partial ? [brokenNote(broken.size, partial)] : []),
  ];

  return {
    view,
    unavailable: null,
    computed: true,
    value: (id) => changes.values.get(id),
    flag: (id) =>
      oneFlag(
        flagsOfChange(
          dataset,
          { period: from, flag: flagAt(start, id, from) },
          { period, flag: flagAt(end, id, period) },
          broken.has(id) ? crossed.of(id) : null,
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
    broken: partial && {
      text: brokenNote(broken.size, partial),
      view: partial.start === null ? null : { kind: 'change', from: partial.start },
    },
  };
}

/** The places with a value at both ends whose change crosses a break in the series: left out, and counted apart. */
export function brokenPlaces(
  from: ReadonlyMap<string, number>,
  to: ReadonlyMap<string, number>,
  crossed: SpanBreaks,
): ReadonlySet<string> {
  return crossed.breaks.length === 0
    ? new Set()
    : new Set([...from.keys()].filter((id) => to.has(id) && crossed.of(id) !== null));
}

/** "3 places are left out. No change from 2010 to 2024 is given: the method changed in 2012…" */
export function brokenNote(places: number, why: ChangeBreak): string {
  const left = placeCount(places);
  return $localize`:Note of a map of changes over time when the change of some places crosses a break in the series; the count is "1 place", "3 places", why one or more sentences@@seriesBreaks.change.leftOut:Left out for a change of method: ${left}:places:. ${why.text}:why:`;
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
 * estimated, 2024"), keeping a series break, a coverage gap or a small group of either end.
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
    ...(flags.some((f) => f.smallGroup) ? { smallGroup: true as const } : {}),
    ...explainedTogether(flags),
  };
}
