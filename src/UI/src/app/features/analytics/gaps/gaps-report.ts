import { DatasetInfo, IndicatorDefinition } from '../../../interfaces/catalog';
import { formatPeriod } from '../../../core/i18n/format';
import { kindLabel } from '../../../core/data/indicator-kind';
import { splitCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { ValueFlag, valueFlag } from '../../../shared/analytics/flags';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import {
  CatchUp,
  MIN_INEQUALITY_PLACES,
  PeriodSpread,
  PeriodSummary,
  RatioBasis,
} from '../../../shared/analytics/inequality';
import { differenceUnit } from '../../../shared/analytics/value-view-difference';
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
  noWeightPeriodsNote,
  REGRESSION_NOTE,
  SINGLE_PERIOD_NOTE,
  WEIGHT_BASE_NOTE,
  weightedNote,
  weightSourceNote,
  withoutWeightNote,
} from './gaps-texts';
import { PeriodWeighting, periodRuns, weightRuns, WeightSource } from './gaps-weights';

/** One period's measured values (coverage gaps apart) and what was left out. */
export interface PeriodValues {
  readonly period: string;
  readonly values: ReadonlyMap<string, number>;
  readonly gaps: ReadonlySet<string>;
  readonly gapLabels: readonly string[];
  /** Whether a value of the period carries a flag the catalog marks as a break in the series. */
  readonly seriesBreak: boolean;
  /** That break flag (the first by code), so the measure's line breaks there with its words; null when none. */
  readonly breakFlag: ValueFlag | null;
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
    const breakFlag =
      [...codes]
        .sort()
        .map((c) => valueFlag(dataset, c))
        .find((f) => f?.seriesBreak) ?? null;
    return {
      period,
      values: split.measured,
      gaps: split.gaps,
      gapLabels: split.labels,
      seriesBreak: breakFlag !== null,
      breakFlag,
    };
  });
}

/** One period as the line, the table, the notes and the CSV read it: its measures and its series break. */
export interface PeriodRow {
  readonly summary: PeriodSummary;
  readonly seriesBreak: boolean;
  /** The break flag (the first by code), so the measure's line breaks there with its words; null when none. */
  readonly breakFlag: ValueFlag | null;
}

/** The coverage gaps left out over every period (ADR-0027): the places, each counted once, and the flags' labels. */
export interface GapsLeftOut {
  readonly places: number;
  readonly labels: readonly string[];
}

export interface GapsNotesInput {
  readonly levelNoun: string;
  readonly indicator: IndicatorDefinition | undefined;
  readonly basis: RatioBasis | null;
  readonly periods: readonly { readonly period: string; readonly seriesBreak: boolean }[];
  readonly spreads: readonly PeriodSpread[];
  /** The coverage gaps left out over every period. */
  readonly gaps: GapsLeftOut;
  /** "3 municipalities", from the catalog's level names. */
  readonly levelCount: (n: number) => string;
  /** Weighted by population (wave 22): each period's population and what was left out; absent: unweighted. */
  readonly weighting?: {
    readonly sources: ReadonlyMap<string, WeightSource>;
    readonly periods: readonly PeriodWeighting[];
    /** Places with a value but no population above 0 at one period at least. */
    readonly withoutWeight: number;
  };
}

/** "2010–2013, 2015": periods of `all` as runs. */
function runsText(all: readonly string[], some: readonly string[]): string {
  return periodRuns(all, some)
    .map((r) => r.map(formatPeriod).join('–'))
    .join(', ');
}

/** The notes of the tab: how to read it, the indicator's traits, and what was left out and why. */
export function gapsNotes(input: GapsNotesInput): string[] {
  const { periods, spreads, basis, indicator, levelCount } = input;
  const list = (ps: readonly string[]) => ps.map(formatPeriod).join(', ');
  const weighting = input.weighting;
  const lines = [
    weighting ? weightedNote(input.levelNoun) : ecologicalNote(input.levelNoun),
    FIFTHS_NOTE,
    ...traitNotes(indicator),
    ...(kindLabel(indicator) ? [kindLabel(indicator)!] : []),
  ];
  if (!basis && indicator) {
    lines.push(noRatioReason(indicator.unit));
  }
  if (weighting) {
    const all = periods.map((p) => p.period);
    for (const run of weightRuns(all, weighting.sources)) {
      lines.push(
        weightSourceNote(
          run.population.indicator.name,
          run.population.dataset.title,
          runsText(all, run.periods),
        ),
      );
    }
    lines.push(WEIGHT_BASE_NOTE);
    const none = weighting.periods.filter((w) => !w.hasPopulation).map((w) => w.period);
    if (none.length > 0) {
      lines.push(noWeightPeriodsNote(runsText(all, none)));
    }
    if (weighting.withoutWeight > 0) {
      lines.push(withoutWeightNote(levelCount(weighting.withoutWeight)));
    }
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
  if (input.gaps.places > 0) {
    lines.push(gapsNote(levelCount(input.gaps.places), input.gaps.labels.join('; ')));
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

/**
 * The CSV of the measures: one row per period (machine numbers, English headers). Weighted (wave 22): the weighted
 * mean, CV and Gini, the places counted and left out, and the population of each period as more columns.
 */
export function spreadCsv(
  spreads: readonly PeriodSpread[],
  unit: string,
  weighting?: {
    readonly periods: readonly PeriodWeighting[];
    readonly sources: ReadonlyMap<string, WeightSource>;
  },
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
    `top_minus_bottom [${differenceUnit(unit)}]`,
    ...(weighting
      ? [
          'places_weighted',
          'places_without_population',
          `weighted_mean [${unit}]`,
          'weighted_coefficient_of_variation',
          'weighted_gini',
          'population_dataset',
          'population_indicator',
          'population_period',
        ]
      : []),
  ];
  const rows = spreads.map((s) => [
    s.period,
    s.n,
    s.n > 0 ? s.mean : null,
    s.n > 1 ? s.sd : null,
    s.cv,
    s.gini,
    s.bottom?.count ?? null,
    s.bottom?.mean ?? null,
    s.bottom?.median ?? null,
    s.top?.count ?? null,
    s.top?.mean ?? null,
    s.top?.median ?? null,
    s.ratio,
    s.gap,
    ...(weighting ? weightedCells(s.period, weighting) : []),
  ]);
  return { header, rows };
}

function weightedCells(
  period: string,
  weighting: {
    readonly periods: readonly PeriodWeighting[];
    readonly sources: ReadonlyMap<string, WeightSource>;
  },
): Cell[] {
  const w = weighting.periods.find((p) => p.period === period);
  const source = weighting.sources.get(period);
  return [
    w?.hasPopulation ? w.n : null,
    w ? w.withoutWeight : null,
    w?.mean ?? null,
    w?.cv ?? null,
    w?.gini ?? null,
    source?.population.ref.datasetId ?? null,
    source?.population.ref.indicatorId ?? null,
    source?.period ?? null,
  ];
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
