import { DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { SeriesPoint } from '../../interfaces/observations';
import { ObservationIndex } from './observation-index';

/**
 * A value's source status flag ("p" = "provisional"), in the source's own words from the dataset's catalog `flags`
 * (ADR-0009, 2026-12-02 amendment). The app never hard-codes what a code means.
 */
export interface ValueFlag {
  readonly code: string;
  /** The source's label, or a neutral phrase when the source did not describe the code. */
  readonly label: string;
  /** Whether `label` comes from the source. */
  readonly described: boolean;
  /** Present when the catalog says the code marks a break in the time series. */
  readonly seriesBreak?: true;
  /** Present when the catalog marks the code as a coverage gap: not a measured value (ADR-0027). */
  readonly coverageGap?: true;
  /** Present when the catalog marks the code as a small group: a real value, but never ranked or judged (ADR-0103). */
  readonly smallGroup?: true;
  /** Where the flag is explained (ADR-0122); absent when no page lists it, or for two flags of two datasets. */
  readonly explained?: FlagPlace;
}

/** A dataset's page that explains a flag: at the flag itself, or at the list of flags for two joined into one. */
export interface FlagPlace {
  readonly datasetId: string;
  readonly code?: string;
}

/** A point of a time series with its source flag (trend charts). */
export interface FlaggedPoint extends SeriesPoint {
  readonly flag?: ValueFlag | null;
}

/** A period where a shown series breaks, with the flag that says so. */
export interface SeriesBreak {
  readonly period: string;
  readonly flag: ValueFlag;
}

/** The flag of a value of `dataset`, or null when the value has none. */
export function valueFlag(
  dataset: (Pick<DatasetInfo, 'flags'> & Partial<Pick<DatasetInfo, 'id'>>) | null | undefined,
  code: string | null | undefined,
): ValueFlag | null {
  if (!code) {
    return null;
  }
  const entry = dataset?.flags?.find((f) => f.code === code);
  const flag: ValueFlag = entry?.label
    ? { code, label: entry.label, described: true }
    : {
        code,
        label: $localize`:Name of a source status flag the source did not describe, e.g. 'flag “x”'@@core.flags.unnamedFlag:flag “${code}:code:”`,
        described: false,
      };
  return {
    ...flag,
    ...(entry?.seriesBreak ? { seriesBreak: true as const } : {}),
    ...(entry?.coverageGap ? { coverageGap: true as const } : {}),
    ...(entry?.smallGroup ? { smallGroup: true as const } : {}),
    ...(entry && dataset?.id ? { explained: { datasetId: dataset.id, code } } : {}),
  };
}

/** Where two or more flags shown as one are explained: together, when one dataset lists them all; else nowhere. */
export function explainedTogether(flags: readonly ValueFlag[]): Pick<ValueFlag, 'explained'> {
  const [first, ...rest] = flags.map((f) => f.explained);
  if (!first || rest.some((e) => e?.datasetId !== first.datasetId)) {
    return {};
  }
  return {
    explained: rest.every((e) => e?.code === first.code) ? first : { datasetId: first.datasetId },
  };
}

/**
 * Whether a value is compared with a reference in words ("Worse than Romania"): not a coverage gap, which is no
 * measurement (ADR-0027), nor a share of a small group, which one person more would turn round (ADR-0103).
 */
export function isJudged(
  flag: Pick<ValueFlag, 'coverageGap' | 'smallGroup'> | null | undefined,
): boolean {
  return !flag?.coverageGap && !flag?.smallGroup;
}

/** One place's time series of an indicator, each point with its source flag. */
export function flaggedSeries(
  index: ObservationIndex,
  dataset: Pick<DatasetInfo, 'flags'>,
  indicatorId: string,
  geoId: string,
): FlaggedPoint[] {
  return index.series(indicatorId, geoId).map((p) => ({
    ...p,
    flag: valueFlag(dataset, index.flag(indicatorId, geoId, p.period)),
  }));
}

/**
 * The periods where any of `series` carries a flag the catalog marks as a break in the time series, sorted by
 * period (one entry per period and code). The flag says the series breaks at that period: values from it on are
 * not fully comparable with earlier ones.
 */
export function seriesBreaks(
  series: readonly { readonly points: readonly FlaggedPoint[] }[],
): SeriesBreak[] {
  const breaks = new Map<string, SeriesBreak>();
  for (const s of series) {
    for (const p of s.points) {
      if (p.flag?.seriesBreak) {
        breaks.set(`${p.period}\u0000${p.flag.code}`, { period: p.period, flag: p.flag });
      }
    }
  }
  return [...breaks.values()].sort(
    (a, b) => a.period.localeCompare(b.period) || a.flag.code.localeCompare(b.flag.code),
  );
}

/**
 * Place id → the flag of its value of one indicator and period, in words (map tooltips); null when the value has
 * none or the index is not the dataset's (still loading another one).
 */
export function flagLookup(
  index: ObservationIndex | undefined,
  option: { readonly dataset: DatasetInfo; readonly indicator: IndicatorDefinition } | undefined,
  period: string | undefined,
): (id: string) => string | null {
  if (!index || !option || !period || index.datasetId !== option.dataset.id) {
    return () => null;
  }
  return (id) =>
    valueFlag(option.dataset, index.flag(option.indicator.id, id, period))?.label ?? null;
}

/** "16,800 EUR (provisional)": a value's text with its flag in words. */
export function withFlag(text: string, flag: ValueFlag | null | undefined): string {
  return flag ? `${text} (${flag.label})` : text;
}

/**
 * The flags of a change between two values, each naming the period it belongs to ("provisional, 2024"); one entry
 * when both ends carry the same code ("provisional, 2023 and 2024"). Periods are passed already formatted.
 */
export function changeFlags(
  from: { readonly period: string; readonly flag: ValueFlag | null },
  to: { readonly period: string; readonly flag: ValueFlag | null },
): ValueFlag[] {
  if (from.flag && to.flag && from.flag.code === to.flag.code) {
    const label = $localize`:A flag of both ends of a change, e.g. "provisional, 2023 and 2024"@@core.flags.bothPeriods:${to.flag.label}:flag:, ${from.period}:from: and ${to.period}:to:`;
    return [{ ...to.flag, label }];
  }
  return [from, to].flatMap((end) =>
    end.flag ? [{ ...end.flag, label: `${end.flag.label}, ${end.period}` }] : [],
  );
}

/** Hover text of a flag: "Source flag “p”: provisional"; a small group's is the app's own note, not a source's flag. */
export function flagTitle(flag: ValueFlag): string {
  if (flag.smallGroup) {
    return flag.label;
  }
  return flag.described
    ? $localize`:Hover text of a value's source flag with the source's label@@core.flags.title:Source flag “${flag.code}:code:”: ${flag.label}:label:`
    : $localize`:Hover text of a source flag without a description@@core.flags.titleUndescribed:Source flag “${flag.code}:code:”, not described by the source`;
}

/**
 * Legend of the distinct flags among `flags`, ordered by code (and label): "b = break in time series; p = provisional".
 * Null when there are none.
 */
export function flagLegend(flags: Iterable<ValueFlag | null | undefined>): string | null {
  // Keyed by code and label: the flags of a change carry their period in the label ("provisional, 2020" and
  // "provisional, 2024" are two entries under the same code "p"); other flags have one label per code.
  const byCode = new Map<string, ValueFlag>();
  for (const flag of flags) {
    if (flag) {
      byCode.set(`${flag.code}\u0000${flag.label}`, flag);
    }
  }
  if (byCode.size === 0) {
    return null;
  }
  return [...byCode.values()]
    .sort((a, b) => a.code.localeCompare(b.code) || a.label.localeCompare(b.label))
    .map((f) =>
      f.smallGroup
        ? f.label
        : `${f.code} = ${f.described ? f.label : $localize`:Legend entry of a flag code the source did not describe, after "x ="@@core.flags.undescribed:not described by the source`}`,
    )
    .join('; ');
}
