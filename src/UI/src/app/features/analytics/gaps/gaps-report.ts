import { DatasetInfo, IndicatorDefinition } from '../../../interfaces/catalog';
import { formatPeriod } from '../../../core/i18n/format';
import { kindLabel } from '../../../core/data/indicator-kind';
import { splitCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { valueFlag } from '../../../shared/analytics/flags';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import {
  CatchUp,
  MIN_INEQUALITY_PLACES,
  PeriodSpread,
  RatioBasis,
} from '../../../shared/analytics/inequality';
import { traitNotes } from '../../../shared/indicators/indicator-traits';
import {
  baseNotPositiveNote,
  breakNote,
  ecologicalNote,
  FIFTHS_NOTE,
  fewPlacesNote,
  gapsNote,
  missingEndNote,
  negativesNote,
  noRatioReason,
  placesChangeNote,
  REGRESSION_NOTE,
  SINGLE_PERIOD_NOTE,
} from './gaps-texts';

/** One period's measured values (coverage gaps apart) and what was left out. */
export interface PeriodValues {
  readonly period: string;
  readonly values: ReadonlyMap<string, number>;
  readonly gaps: ReadonlySet<string>;
  readonly gapLabels: readonly string[];
  /** Whether a value of the period carries a flag the catalog marks as a break in the series. */
  readonly seriesBreak: boolean;
}

/** Every period's values of one indicator at the places, coverage gaps left out (ADR-0027), breaks noted. */
export function periodValues(
  index: ObservationIndex,
  dataset: DatasetInfo,
  indicatorId: string,
  periods: readonly string[],
  placeIds: ReadonlySet<string>,
): PeriodValues[] {
  return periods.map((period) => {
    const raw = index.valuesAt(indicatorId, period, placeIds);
    const split = splitCoverageGaps(raw, index, dataset, indicatorId, period);
    const codes = new Set(
      [...raw.keys()].flatMap((id) => index.flag(indicatorId, id, period) ?? []),
    );
    return {
      period,
      values: split.measured,
      gaps: split.gaps,
      gapLabels: split.labels,
      seriesBreak: [...codes].some((c) => valueFlag(dataset, c)?.seriesBreak),
    };
  });
}

export interface GapsNotesInput {
  readonly levelNoun: string;
  readonly indicator: IndicatorDefinition | undefined;
  readonly basis: RatioBasis | null;
  readonly periods: readonly PeriodValues[];
  readonly spreads: readonly PeriodSpread[];
  /** "3 municipalities", from the catalog's level names. */
  readonly levelCount: (n: number) => string;
}

/** The notes of the tab: how to read it, the indicator's traits, and what was left out and why. */
export function gapsNotes(input: GapsNotesInput): string[] {
  const { periods, spreads, basis, indicator, levelCount } = input;
  const list = (ps: readonly string[]) => ps.map(formatPeriod).join(', ');
  const lines = [
    ecologicalNote(input.levelNoun),
    FIFTHS_NOTE,
    ...traitNotes(indicator),
    ...(kindLabel(indicator) ? [kindLabel(indicator)!] : []),
  ];
  if (!basis && indicator) {
    lines.push(noRatioReason(indicator.unit));
  }
  if (periods.length === 1) {
    lines.push(SINGLE_PERIOD_NOTE);
  }
  const negative = spreads.filter((s) => s.negatives > 0).map((s) => s.period);
  if (basis && negative.length > 0) {
    lines.push(negativesNote(list(negative)));
  }
  const few = spreads.filter((s) => s.n < MIN_INEQUALITY_PLACES).map((s) => s.period);
  if (few.length > 0) {
    lines.push(fewPlacesNote(list(few)));
  }
  const counted = spreads.filter((s) => s.n >= MIN_INEQUALITY_PLACES).map((s) => s.n);
  if (counted.length > 1 && Math.min(...counted) !== Math.max(...counted)) {
    lines.push(placesChangeNote(Math.min(...counted), Math.max(...counted)));
  }
  const gapPlaces = new Set(periods.flatMap((p) => [...p.gaps]));
  if (gapPlaces.size > 0) {
    const labels = [...new Set(periods.flatMap((p) => p.gapLabels))].sort();
    lines.push(gapsNote(levelCount(gapPlaces.size), labels.join('; ')));
  }
  const breaks = periods.filter((p) => p.seriesBreak).map((p) => p.period);
  if (breaks.length > 0) {
    lines.push(breakNote(list(breaks)));
  }
  return [...new Set(lines)];
}

/** The notes of the catching-up scatter: regression to the mean, then the places left out. */
export function catchNotes(result: CatchUp, levelCount: (n: number) => string): string[] {
  return [
    REGRESSION_NOTE,
    ...(result.missingEnd > 0 ? [missingEndNote(levelCount(result.missingEnd))] : []),
    ...(result.baseNotPositive > 0
      ? [baseNotPositiveNote(levelCount(result.baseNotPositive))]
      : []),
  ];
}

type Cell = string | number | null;

/** The CSV of the measures: one row per period (machine numbers, English headers). */
export function spreadCsv(
  spreads: readonly PeriodSpread[],
  unit: string,
): { header: string[]; rows: Cell[][] } {
  const header = [
    'period',
    'places',
    `mean [${unit}]`,
    `standard_deviation [${unit}]`,
    'coefficient_of_variation',
    'gini',
    'bottom_fifth_places',
    `bottom_fifth_mean [${unit}]`,
    `bottom_fifth_median [${unit}]`,
    'top_fifth_places',
    `top_fifth_mean [${unit}]`,
    `top_fifth_median [${unit}]`,
    'top_bottom_ratio',
    `top_minus_bottom [${unit}]`,
  ];
  const rows = spreads.map((s) => [
    s.period,
    s.n,
    s.n > 0 ? s.mean : null,
    s.n > 1 ? s.sd : null,
    s.cv,
    s.gini,
    s.bottom?.ids.length ?? null,
    s.bottom?.mean ?? null,
    s.bottom?.median ?? null,
    s.top?.ids.length ?? null,
    s.top?.mean ?? null,
    s.top?.median ?? null,
    s.ratio,
    s.gap,
  ]);
  return { header, rows };
}

/** The CSV of the catching-up scatter: one row per place, the summary as note lines. */
export function catchCsv(input: {
  readonly result: CatchUp;
  readonly names: ReadonlyMap<string, string>;
  readonly levelNoun: string;
  readonly from: string;
  readonly to: string;
  readonly unit: string;
  readonly changeHeader: string;
  readonly control: {
    readonly name: string;
    readonly period: string;
    readonly unit: string;
    readonly values: ReadonlyMap<string, number>;
  } | null;
}): { header: string[]; rows: Cell[][]; summary: string[] } {
  const { result, control } = input;
  const header = [
    'geo_id',
    input.levelNoun || 'name',
    `value ${input.from} [${input.unit}]`,
    `value ${input.to} [${input.unit}]`,
    input.changeHeader,
    ...(control ? [`${control.name} (${control.period}) [${control.unit}]`] : []),
  ];
  const rows = result.points.map((p) => [
    p.id,
    input.names.get(p.id) ?? p.id,
    p.start,
    p.end,
    p.change,
    ...(control ? [control.values.get(p.id) ?? null] : []),
  ]);
  const summary = [
    `spearman_rho = ${result.rho ?? ''}; n = ${result.points.length}`,
    ...(result.partial
      ? [
          `partial_spearman_rho (size held fixed) = ${result.partial.rho ?? ''}; n = ${result.partial.n}`,
        ]
      : []),
  ];
  return { header, rows, summary };
}
