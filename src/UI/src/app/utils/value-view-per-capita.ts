import type { CountryContent } from '../constants/country-content.constants';
import { DatasetInfo, IndicatorRef, indicatorKey } from '../interfaces/catalog';
import { GeoLevel } from '../interfaces/geography';
import { ValueFlag, valueFlag } from './flags';
import { formatNumber, formatPeriod, formatValue, unitLabel } from './format';
import { yearOf } from './observation-parts';
import { median } from './stats';
import type {
  CsvInputColumn,
  ValueView,
  ViewChoice,
  ViewContext,
  ViewedValues,
  ViewInputs,
  ViewNeed,
  ViewOption,
} from './value-view';

/**
 * The `perCapita` and `perArea` branches of the value view (wave 11, agent P; ADR-0030 amendment): an
 * `aggregation: sum` indicator divided by the level's population (`countryContent.populationIndicators`, the same year
 * else the latest earlier one, named) or by its area in km² (`countryContent.areaIndicators`, its latest period).
 * The level's period is used for every place that has it; a place without it is divided by its own latest earlier
 * value, named in its flag, tooltip and CSV row and counted in a note (owner, 2026-12-04: "both").
 * Never for a population or area indicator itself. Marked "(computed)" everywhere.
 */
export type PerCapitaView = Extract<ValueView, { readonly kind: 'perCapita' | 'perArea' }>;

/** The multipliers a per-inhabitant value may carry, smallest first: per inhabitant, per 1,000, per 100,000. */
export const CAPITA_SCALES: readonly number[] = [1, 1000, 100000];

/**
 * The smallest of {@link CAPITA_SCALES} at which the median of the positive ratios reads as 1 or more ("0.3 per
 * inhabitant" becomes "300 per 1,000"); 1 when there is no positive ratio, the largest when even that stays below 1.
 */
export function chooseScale(ratios: readonly number[]): number {
  const positive = ratios.filter((r) => r > 0 && Number.isFinite(r));
  if (positive.length === 0) {
    return 1;
  }
  const mid = median(positive);
  return CAPITA_SCALES.find((s) => mid * s >= 1) ?? CAPITA_SCALES[CAPITA_SCALES.length - 1];
}

/** Decimals for values whose median is `scaledMedian`: 0 from 100 up, 1 from 10 up, else 2. */
export function scaledDecimals(scaledMedian: number): number {
  return scaledMedian >= 100 ? 0 : scaledMedian >= 10 ? 1 : 2;
}

/**
 * The population periods worth loading for a value of `period`: every one up to its year, ascending (the level's
 * period, and each place's own fallback when it lacks that one). `periods` is the population dataset's list; empty
 * when none is in or before the year.
 */
export function populationPeriodsFor(periods: readonly string[], period: string): string[] {
  const year = yearOf(period);
  return [...periods].filter((p) => yearOf(p) <= year).sort();
}

/**
 * Each place's denominator: its value at `period` (the level's), else its latest value at an earlier period of
 * `earlier` (ascending); a place with neither is absent.
 */
export function placeDenominators(
  read: (placeId: string, period: string) => number | undefined,
  placeIds: Iterable<string>,
  period: string,
  earlier: readonly string[],
): ReadonlyMap<string, { readonly value: number; readonly period: string }> {
  const fallback = earlier.filter((p) => p < period).reverse();
  const result = new Map<string, { value: number; period: string }>();
  for (const id of placeIds) {
    for (const p of [period, ...fallback]) {
      const value = read(id, p);
      if (value !== undefined) {
        result.set(id, { value, period: p });
        break;
      }
    }
  }
  return result;
}

/**
 * The population period used for a value of `period`: the same year when `held` (periods with data, ascending) has it,
 * else the latest earlier one; null when neither.
 */
export function usedPopulationPeriod(held: readonly string[], period: string): string | null {
  const year = yearOf(period);
  return (
    [...held]
      .filter((p) => yearOf(p) <= year)
      .sort()
      .at(-1) ?? null
  );
}

function sameRef(ref: IndicatorRef, datasetId: string, indicatorId: string): boolean {
  return ref.datasetId === datasetId && ref.indicatorId === indicatorId;
}

/** Whether an indicator is itself a population or an area one (never divided by itself). */
function isDenominator(content: CountryContent, datasetId: string, indicatorId: string): boolean {
  return [...(content.populationIndicators ?? []), ...(content.areaIndicators ?? [])].some((r) =>
    sameRef(r, datasetId, indicatorId),
  );
}

/** The refs of `refs` whose dataset is in the catalog, has the level and holds the indicator, in order. */
function availableAt(
  refs: readonly IndicatorRef[] | undefined,
  datasets: readonly DatasetInfo[],
  level: GeoLevel,
): { readonly ref: IndicatorRef; readonly dataset: DatasetInfo; readonly name: string }[] {
  return (refs ?? []).flatMap((ref) => {
    const dataset = datasets.find((d) => d.id === ref.datasetId);
    const indicator = dataset?.indicators.find((i) => i.id === ref.indicatorId);
    return dataset && indicator && dataset.geoLevels.includes(level)
      ? [{ ref, dataset, name: indicator.name }]
      : [];
  });
}

/** Whether the main indicator may be divided at all: a sum, and not a population or an area itself. */
function divisible(context: ViewContext): boolean {
  const { dataset, indicator } = context.subject;
  return (
    indicator.aggregation === 'sum' && !isDenominator(context.content, dataset.id, indicator.id)
  );
}

/** "Per inhabitant", with the level's population indicators as choices; null when it cannot be offered. */
export function perCapitaOption(context: ViewContext): ViewOption | null {
  if (!divisible(context)) {
    return null;
  }
  const available = availableAt(
    context.content.populationIndicators,
    context.datasets,
    context.subject.level,
  );
  if (available.length === 0) {
    return null;
  }
  const choices: ViewChoice[] = available.map((a) => ({
    value: indicatorKey(a.ref),
    label: `${a.name} (${a.dataset.title})`,
  }));
  return {
    kind: 'perCapita',
    label: $localize`:Option of the values select, the value divided by the population@@perCapita.option.capita:Per inhabitant`,
    choiceLabel: $localize`:Label of the select of which population indicator divides the values@@perCapita.option.population:Population`,
    choices,
    view: { kind: 'perCapita', population: available[0].ref },
  };
}

/** "Per km²"; null when it cannot be offered (no area at the level, a population or area indicator). */
export function perAreaOption(context: ViewContext): ViewOption | null {
  if (!divisible(context) || !areaAt(context)) {
    return null;
  }
  return {
    kind: 'perArea',
    label: $localize`:Option of the values select, the value divided by the area in square kilometres@@perCapita.option.area:Per km²`,
    view: { kind: 'perArea' },
  };
}

/** The first area indicator the level has. */
function areaAt(context: ViewContext): IndicatorRef | null {
  return (
    availableAt(context.content.areaIndicators, context.datasets, context.subject.level)[0]?.ref ??
    null
  );
}

/** The population or area dataset and the periods the division needs. */
export function perCapitaNeeds(view: PerCapitaView, context: ViewContext): readonly ViewNeed[] {
  if (view.kind === 'perArea') {
    const area = areaAt(context);
    return area ? [{ datasetId: area.datasetId, periods: null }] : [];
  }
  const dataset = context.datasets.find((d) => d.id === view.population.datasetId);
  if (!dataset) {
    return [];
  }
  const periods = populationPeriodsFor(dataset.periods, context.subject.period);
  return periods.length > 0 ? [{ datasetId: dataset.id, periods }] : [];
}

/** The text "per inhabitant", "per 1,000 inhabitants" for a scale. */
function perText(scale: number): string {
  return scale === 1
    ? $localize`:Unit of a value divided by the population, one inhabitant@@perCapita.unit.one:per inhabitant`
    : $localize`:Unit of a value divided by the population; SCALE is 1,000 or 100,000@@perCapita.unit.many:per ${formatNumber(scale)}:scale: inhabitants`;
}

/** The denominator of every place and how it is named. */
interface Denominator {
  /** Place id → denominator (population or km²), before any 0 is dropped. */
  value(placeId: string): number | undefined;
  /** The period of a place's denominator: the level's, or the place's own latest earlier one. */
  periodOf(placeId: string): string | undefined;
  readonly flagOf: (placeId: string) => ValueFlag | null;
  /** The level's period: the one most places use. */
  readonly period: string;
  /** The denominator's name, for the tooltip ("Population by domicile"). */
  readonly name: string;
  /** The column header of the denominator and its period in the CSV. */
  readonly header: string;
  readonly periodHeader: string;
  /** Where the denominator comes from, for the notes. */
  readonly source: string;
}

function populationDenominator(
  view: Extract<PerCapitaView, { kind: 'perCapita' }>,
  inputs: ViewInputs,
): Denominator | string {
  const index = inputs.extra.get(view.population.datasetId);
  if (!index) {
    return $localize`:Why per inhabitant cannot be shown, the population is not loaded@@perCapita.why.noPopulation:The population needed to divide by is not available here.`;
  }
  const id = view.population.indicatorId;
  const held = index.periods(id).filter((p) => index.holds(p));
  const period = usedPopulationPeriod(held, inputs.period);
  if (!period) {
    return $localize`:Why per inhabitant cannot be shown, no population in or before the year; PERIOD is the period@@perCapita.why.noPopulationYear:No population is published for ${formatPeriod(inputs.period)}:period: or any earlier year.`;
  }
  const dataset = inputs.context?.datasets.find((d) => d.id === view.population.datasetId);
  const name = dataset?.indicators.find((i) => i.id === id)?.name ?? id;
  const byPlace = placeDenominators(
    (p, at) => index.value(id, p, at),
    [...inputs.placeIds, inputs.countryCode],
    period,
    held,
  );
  return {
    value: (p) => byPlace.get(p)?.value,
    periodOf: (p) => byPlace.get(p)?.period,
    flagOf: (p) => {
      const at = byPlace.get(p)?.period;
      return at ? valueFlag(dataset, index.flag(id, p, at)) : null;
    },
    period,
    name,
    header: 'Population',
    periodHeader: 'Population period',
    source: `${name} ${formatPeriod(period)}`,
  };
}

function areaDenominator(inputs: ViewInputs): Denominator | string {
  const ref = inputs.context ? areaAt(inputs.context) : null;
  const index = ref ? inputs.extra.get(ref.datasetId) : undefined;
  if (!ref || !index) {
    return $localize`:Why per km² cannot be shown, the area is not loaded@@perCapita.why.noArea:The area needed to divide by is not available here.`;
  }
  const period = index.latestPeriod(ref.indicatorId);
  if (!period) {
    return $localize`:Why per km² cannot be shown, the area dataset has no value@@perCapita.why.noAreaValue:The area dataset holds no value.`;
  }
  const dataset = inputs.context?.datasets.find((d) => d.id === ref.datasetId);
  const name = dataset?.indicators.find((i) => i.id === ref.indicatorId)?.name ?? ref.indicatorId;
  const byPlace = placeDenominators(
    (p, at) => index.value(ref.indicatorId, p, at),
    [...inputs.placeIds, inputs.countryCode],
    period,
    index.periods(ref.indicatorId),
  );
  return {
    value: (p) => byPlace.get(p)?.value,
    periodOf: (p) => byPlace.get(p)?.period,
    flagOf: (p) => {
      const at = byPlace.get(p)?.period;
      return at ? valueFlag(dataset, index.flag(ref.indicatorId, p, at)) : null;
    },
    period,
    name,
    header: 'Area (km²)',
    periodHeader: 'Area period',
    source: `${name} ${formatPeriod(period)}`,
  };
}

/** One value's flag with its denominator's: each named with its period; null when neither has one. */
function combinedFlag(
  own: ValueFlag | null,
  ownPeriod: string,
  denominator: ValueFlag | null,
  denominatorPeriod: string,
  denominatorName: string,
): ValueFlag | null {
  const parts = [
    own && { flag: own, text: `${own.label} (${formatPeriod(ownPeriod)})` },
    denominator && {
      flag: denominator,
      text: `${denominatorName} ${formatPeriod(denominatorPeriod)}: ${denominator.label}`,
    },
  ].filter((p): p is { flag: ValueFlag; text: string } => !!p);
  if (parts.length === 0) {
    return null;
  }
  const gap = parts.find((p) => p.flag.coverageGap);
  return {
    code: parts.map((p) => p.flag.code).join('+'),
    label: parts.map((p) => p.text).join('; '),
    described: parts.every((p) => p.flag.described),
    ...(gap ? { coverageGap: true as const } : {}),
  };
}

/**
 * The computed values; a string says why they cannot be computed here (shown in a notice, with the published values),
 * null that the branch is not built yet.
 */
export function perCapitaValues(
  view: PerCapitaView,
  inputs: ViewInputs,
): ViewedValues | string | null {
  const { index, indicator, dataset, period, placeIds, countryCode } = inputs;
  if (!index.holds(period) || index.datasetId !== dataset.id) {
    return null;
  }
  const denominator =
    view.kind === 'perCapita' ? populationDenominator(view, inputs) : areaDenominator(inputs);
  if (typeof denominator === 'string') {
    return denominator;
  }
  const own = index.valuesAt(indicator.id, period, placeIds);
  const ratio = (v: number, d: number | undefined): number | undefined =>
    d !== undefined && d > 0 && Number.isFinite(v / d) ? v / d : undefined;
  // Places with a published value: the ones the denominator leaves out are counted, never dropped silently.
  let missing = 0;
  let zero = 0;
  const earlier: string[] = [];
  const ratios = new Map<string, number>();
  for (const [id, v] of own) {
    const d = denominator.value(id);
    const r = ratio(v, d);
    if (r !== undefined) {
      ratios.set(id, r);
      const at = denominator.periodOf(id);
      if (at && at !== denominator.period) {
        earlier.push(at);
      }
    } else if (d === undefined) {
      missing++;
    } else {
      zero++;
    }
  }
  const capita = view.kind === 'perCapita';
  const scale = capita ? chooseScale([...ratios.values()]) : 1;
  const values = new Map([...ratios].map(([id, r]) => [id, r * scale]));
  const decimals = scaledDecimals(values.size > 0 ? median([...values.values()]) : 0);
  const countryRatio = ratio(
    index.value(indicator.id, countryCode, period) ?? NaN,
    denominator.value(countryCode),
  );
  const per = capita
    ? perText(scale)
    : $localize`:Unit of a value divided by the area@@perCapita.unit.area:per km²`;
  const label = capita
    ? $localize`:Legend title suffix of values per inhabitant; UNIT is "per 1,000 inhabitants", PERIOD the population's period@@perCapita.label.capita:${per}:unit:, population ${formatPeriod(denominator.period)}:period: (computed)`
    : $localize`:Legend title suffix of values per km²; PERIOD is the area's period@@perCapita.label.area:${per}:unit:, area ${formatPeriod(denominator.period)}:period: (computed)`;
  const sameYear = yearOf(denominator.period) === yearOf(period);
  const formula = capita
    ? $localize`:Note of values per inhabitant; SCALE is the multiplier, SOURCE the population and its period@@perCapita.note.capita:Computed by the app (ADR-0030): value ÷ population × ${formatNumber(scale)}:scale:, population ${denominator.source}:source:.`
    : $localize`:Note of values per km²; SOURCE the area and its period@@perCapita.note.area:Computed by the app (ADR-0030): value ÷ area in km², area ${denominator.source}:source: (the latest period).`;
  const notes = [
    formula,
    ...(capita && !sameYear
      ? [
          $localize`:Note when the population of an earlier year divides the value; P is the population's period, V the value's@@perCapita.note.earlier:No population for ${formatPeriod(period)}:v:; the latest earlier one (${formatPeriod(denominator.period)}:p:) is used.`,
        ]
      : []),
    ...(earlier.length > 0
      ? [
          $localize`:Note when some places have no denominator for the period most places use and their own latest earlier one is used; N is the count, P that period, OLDEST the oldest period used@@perCapita.note.placeEarlier:Places with no value for ${formatPeriod(denominator.period)}:p:, divided by their own latest earlier one (the oldest ${formatPeriod([...earlier].sort()[0])}:oldest:): ${formatNumber(earlier.length)}:n:.`,
        ]
      : []),
    ...(missing > 0
      ? [
          $localize`:Note of places left out of a per inhabitant or per km² view; N is the count@@perCapita.note.missing:Places left out, no denominator published: ${formatNumber(missing)}:n:.`,
        ]
      : []),
    ...(zero > 0
      ? [
          $localize`:Note of places left out of a per inhabitant or per km² view; N is the count@@perCapita.note.zero:Places left out, the denominator is 0: ${formatNumber(zero)}:n:.`,
        ]
      : []),
  ];
  const csvColumns: CsvInputColumn[] = [
    { header: `${indicator.name} (published)`, value: (id) => own.get(id) ?? null },
    { header: denominator.header, value: (id) => denominator.value(id) ?? null },
    {
      header: denominator.periodHeader,
      value: (id) => denominator.periodOf(id) ?? null,
    },
  ];
  return {
    view,
    unavailable: null,
    computed: true,
    value: (id) => values.get(id),
    flag: (id) =>
      combinedFlag(
        valueFlag(dataset, index.flag(indicator.id, id, period)),
        period,
        denominator.flagOf(id),
        denominator.periodOf(id) ?? denominator.period,
        denominator.header,
      ),
    values: () => values,
    describe: (id) => {
      const d = denominator.value(id);
      const at = denominator.periodOf(id);
      return values.has(id) && d !== undefined && at
        ? $localize`:After a value per inhabitant or per km² in a map tooltip or the place details, its two published inputs; VALUE is the published value with its unit, DENOMINATOR the population or area with its name and period@@perCapita.values.inputs:computed from ${formatValue(own.get(id), indicator.unit, indicator.decimals)}:value: and ${formatNumber(d, Number.isInteger(d) ? 0 : 2)}:amount: (${denominator.name}:name: ${formatPeriod(at)}:period:)`
        : null;
    },
    countryValue: countryRatio === undefined ? undefined : countryRatio * scale,
    label,
    unit: `${unitLabel(indicator.unit)} ${per}`.trim(),
    decimals,
    aggregation: 'none',
    csvColumns,
    notes,
  };
}
