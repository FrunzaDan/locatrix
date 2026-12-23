import { splitCoverageGaps } from './coverage-gaps';
import { valueFlag } from './flags';
import {
  formatDelta,
  formatPeriod,
  formatValue,
  unitLabel as catalogUnitLabel,
} from '../../core/i18n/format';
import { ObservationIndex } from './observation-index';
import { breaksInSpan, ChangeBreak, changeBreak, flagsOfChange, spanHeld } from './series-breaks';
import type {
  CsvInputColumn,
  ValueView,
  ViewContext,
  ViewedValues,
  ViewInputs,
  ViewNeed,
  ViewOption,
} from './value-view';
import { brokenNote, brokenPlaces, changeNeeds, oneFlag, placeCount } from './value-view-change';

/**
 * The `difference` branch of the value view (wave 13, agent V; ADR-0030 wave 13 amendment): value(b) − value(a) in the
 * indicator's own unit, for rates, shares, means and modelled values, where a % change misleads ("from 4 % to 6 %" is
 * +50 %, but the reader means +2 points). A percentage unit gives percentage points ("pp"). A place with a missing end,
 * a coverage gap at either end or a break in the series between them (ADR-0106) is left out and counted. The colour reference is the same difference
 * of the country's published values, else the average of the places shown.
 */
export type DifferenceView = Extract<ValueView, { readonly kind: 'difference' }>;

/** The formula in symbols (a = the earlier value, b = the later one). */
export const DIFFERENCE_FORMULA = 'b − a';

/** The unit of a percentage-point difference. */
export const POINTS_UNIT = 'pp';

/** Whether a catalog unit is a percentage: "percent", "%", or a share like "% of area". */
export function isPercentUnit(unit: string): boolean {
  return unit === 'percent' || unit === '%' || unit.startsWith('% ');
}

/**
 * The unit of a difference: the indicator's own, but percentage points for a percentage ("%" gives "pp", "% of area"
 * gives "pp of area").
 */
export function differenceUnit(unit: string): string {
  if (unit === 'percent' || unit === '%') {
    return POINTS_UNIT;
  }
  return unit.startsWith('% ') ? `${POINTS_UNIT}${unit.slice(1)}` : unit;
}

/** value(b) − value(a), with float noise removed so that equal values give exactly 0. */
export function difference(a: number, b: number): number {
  const d = b - a;
  return Math.abs(d) < 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) ? 0 : d;
}

/** Decimals of a difference: the indicator's own, at least one for points. */
export function differenceDecimals(unit: string, decimals: number): number {
  return isPercentUnit(unit) ? Math.max(decimals, 1) : decimals;
}

/** Whether the indicator may be shown as a difference: no aggregation (rates, shares, means) or modelled. */
export function differenceOffered(context: ViewContext): boolean {
  const { indicator } = context.subject;
  return indicator.aggregation === 'none' || indicator.kind === 'modelled';
}

/**
 * "Difference since …", with the indicator's periods before the shown one as choices (latest first). Null when the
 * indicator is summed (only the % change applies) or the shown period is the first.
 */
export function differenceOption(context: ViewContext): ViewOption | null {
  const earlier = context.periods.filter((p) => p < context.subject.period);
  if (earlier.length === 0 || !differenceOffered(context)) {
    return null;
  }
  return {
    kind: 'difference',
    label: $localize`:Option of the values select, the difference (later minus earlier value) of each place since a period chosen in a second select@@difference.control.option:Difference since …`,
    choiceLabel: $localize`:Label of the select of the earlier period a difference is computed from@@difference.control.since:Since`,
    choices: earlier.map((p) => ({ value: p, label: formatPeriod(p) })),
    view: { kind: 'difference', from: earlier[0] },
  };
}

/** What a % change needs: the main dataset's `from` period, and the periods between where its series may break. */
export function differenceNeeds(view: DifferenceView, context: ViewContext): readonly ViewNeed[] {
  return changeNeeds(view, context);
}

/**
 * The computed values; a string says why they cannot be computed here (shown in a notice, with the published values), a
 * `ChangeBreak` that every difference crosses a break in the series.
 */
export function differenceValues(
  view: DifferenceView,
  inputs: ViewInputs,
): ViewedValues | string | ChangeBreak {
  const { dataset, indicator, period, placeIds, countryCode, index } = inputs;
  const { from } = view;
  const fromLabel = formatPeriod(from);
  const toLabel = formatPeriod(period);
  if (!(from < period)) {
    return $localize`:Why a difference map cannot be shown; from and to are periods, e.g. 2024@@difference.values.notBefore:A difference is computed from an earlier period: ${fromLabel}:from: is not before ${toLabel}:to:.`;
  }
  const end = holding(dataset.id, period, index);
  const start = holding(dataset.id, from, index, inputs.extra.get(dataset.id));
  const span = [start, end];
  if (!end || !start || !spanHeld(span, dataset, inputs.context.periods, from, period)) {
    return $localize`:Why a difference map cannot be shown; from and to are periods, e.g. 2020 and 2024@@difference.values.notLoaded:The values of ${fromLabel}:from: and ${toLabel}:to: could not both be loaded.`;
  }

  const split = (source: ObservationIndex, p: string) =>
    splitCoverageGaps(source.valuesAt(indicator.id, p, placeIds), source, dataset, indicator.id, p);
  const flagAt = (source: ObservationIndex, id: string, p: string) =>
    valueFlag(dataset, source.flag(indicator.id, id, p));
  const a = split(start, from);
  const b = split(end, period);
  const gaps = new Set([...a.gaps, ...b.gaps]);
  const crossed = breaksInSpan(span, dataset, indicator.id, from, period, placeIds);
  const broken = brokenPlaces(a.measured, b.measured, crossed);
  const values = new Map<string, number>();
  let missing = 0;
  for (const id of new Set([...a.measured.keys(), ...b.measured.keys()])) {
    const va = a.measured.get(id);
    const vb = b.measured.get(id);
    if (va === undefined || vb === undefined) {
      missing += gaps.has(id) ? 0 : 1;
    } else if (!broken.has(id)) {
      values.set(id, difference(va, vb));
    }
  }
  if (values.size === 0) {
    if (broken.size > 0) {
      return changeBreak(crossed.breaks, from, period);
    }
    return $localize`:Why a difference map cannot be shown; from and to are periods, e.g. 2020 and 2024@@difference.values.none:No place has a comparable value in both ${fromLabel}:from: and ${toLabel}:to: to compute a difference from.`;
  }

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
      ? difference(countryA, countryB)
      : undefined;

  const unit = differenceUnit(indicator.unit);
  const decimals = differenceDecimals(indicator.unit, indicator.decimals);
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
    missing: placeCount(missing),
    gaps: placeCount(gaps.size),
    breaks: placeCount(broken.size),
  };
  const partial = broken.size > 0 ? changeBreak(crossed.breaks, from, period) : null;
  const key = `${dataset.id}/${indicator.id}`;
  const notes = [
    $localize`:Note of a difference map (CSV, image); key is dataset/indicator; formula is b − a; unit is the unit of the difference, e.g. pp for percentage points@@difference.values.noteFormula:Computed by Clar from published values, not published by the source: difference of ${indicator.name}:indicator: (${key}:key:) from ${fromLabel}:from: (a) to ${toLabel}:to: (b) = ${DIFFERENCE_FORMULA}:formula:, in ${unitLabel(unit)}:unit:.`,
    $localize`:Note of a difference map (CSV, image), the places without a computed value and why; the counts are "1 place", "3 places"@@difference.values.noteLeftOut:Left out: ${left.missing}:missing: with a value in only one of the two periods, ${left.gaps}:gaps: whose value in either period is a coverage gap (not a measured value), ${left.breaks}:breaks: with a series break between the two periods (the two values are not comparable).`,
    countryValue === undefined
      ? $localize`:Note of a difference map (CSV, image), when the country has no difference to compare with@@difference.values.noteReferenceAverage:Colours compare each place with the average difference of the places shown.`
      : $localize`:Note of a difference map (CSV, image); difference is the country’s difference, e.g. +0.4 pp@@difference.values.noteReference:Colours compare each place with the country’s difference, computed the same way from its published values: ${formatDifference(countryValue, unit, decimals)}:difference:.`,
    ...(partial ? [partial.text] : []),
  ];

  return {
    view,
    unavailable: null,
    computed: true,
    value: (id) => values.get(id),
    flag: (id) =>
      oneFlag(
        flagsOfChange(
          dataset,
          { period: from, flag: flagAt(start, id, from) },
          { period, flag: flagAt(end, id, period) },
          broken.has(id) ? crossed.of(id) : null,
        ),
      ),
    values: () => values,
    describe: (id) => {
      const d = values.get(id);
      if (d === undefined) {
        return null;
      }
      const inputsText = $localize`:The two published inputs of a computed difference in a map tooltip or the place details; a and b are values with their unit, from and to periods@@difference.values.inputs:${published(start.value(indicator.id, id, from))}:a: in ${fromLabel}:from: and ${published(end.value(indicator.id, id, period))}:b: in ${toLabel}:to:`;
      return d === 0
        ? $localize`:After a computed difference of 0 in a map tooltip; inputs are the two published values with their periods@@difference.values.noChange:no change, ${inputsText}:inputs:`
        : $localize`:After a computed difference in a map tooltip or the place details; inputs are the two published values with their periods@@difference.values.computedFrom:computed from ${inputsText}:inputs:`;
    },
    countryValue,
    label: $localize`:Added to the legend title and the table header of a difference map; from and to are periods@@difference.values.label:Difference ${fromLabel}:from:–${toLabel}:to: (computed)`,
    unit,
    decimals,
    aggregation: 'none',
    csvColumns,
    notes,
    broken: partial && {
      text: brokenNote(broken.size, partial),
      view: partial.start === null ? null : { kind: 'difference', from: partial.start },
    },
  };
}

/** A difference with its sign: "+2.0 pp", "−1.5 pp", "no change" for 0 (the sign is the reader's cue, not colour). */
export function formatDifference(value: number, unit: string, decimals: number): string {
  if (value === 0) {
    return $localize`:A difference of exactly 0 between two periods@@difference.values.zero:no change`;
  }
  if (unit === POINTS_UNIT || unit.startsWith(`${POINTS_UNIT} `)) {
    // The translated abbreviation of `formatDelta`; what follows ("of area") is the catalog's own text.
    return `${formatDelta(value, 'pp', decimals)}${unit.slice(POINTS_UNIT.length)}`;
  }
  const text = formatValue(Math.abs(value), unit, decimals);
  return `${value > 0 ? '+' : '−'}${text}`;
}

/** The size of a difference, without its sign: "2.0 pp", "3 pp of area", "1,200 EUR"; `unit` is the indicator's own. */
export function differenceSize(value: number, unit: string, decimals: number): string {
  const size = Math.abs(value);
  // "%" becomes the translated abbreviation of `formatDelta`; what follows ("of area") is the catalog's own text.
  return isPercentUnit(unit)
    ? `${formatDelta(size, 'pp', decimals)}${unit.startsWith('% ') ? unit.slice(1) : ''}`.replace(
        /^\+/,
        '',
      )
    : formatValue(size, unit, decimals);
}

/** The unit of a difference in words, for a line above a table: "percentage points (pp)", or the indicator's own unit. */
export function differenceUnitText(unit: string): string {
  const own = differenceUnit(unit);
  return isPercentUnit(unit)
    ? `${unitLabel(POINTS_UNIT)}${own.slice(POINTS_UNIT.length)}`
    : catalogUnitLabel(unit);
}

function unitLabel(unit: string): string {
  return unit === POINTS_UNIT
    ? $localize`:The unit of a difference of two percentages@@difference.values.pointsLong:percentage points (pp)`
    : unit;
}

/** The first index that is the dataset's and holds `period`. */
function holding(
  datasetId: string,
  period: string,
  ...indexes: readonly (ObservationIndex | undefined)[]
): ObservationIndex | undefined {
  return indexes.find((i) => i?.datasetId === datasetId && i.holds(period));
}
