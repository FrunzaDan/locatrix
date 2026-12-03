import { DatasetInfo, IndicatorDefinition } from '../interfaces/catalog';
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
}

/** The flag of a value of `dataset`, or null when the value has none. */
export function valueFlag(
  dataset: Pick<DatasetInfo, 'flags'> | null | undefined,
  code: string | null | undefined,
): ValueFlag | null {
  if (!code) {
    return null;
  }
  const label = dataset?.flags?.find((f) => f.code === code)?.label;
  return label
    ? { code, label, described: true }
    : { code, label: `flag “${code}”`, described: false };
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

/** Hover text of a flag: "Source flag “p”: provisional". */
export function flagTitle(flag: ValueFlag): string {
  return flag.described
    ? `Source flag “${flag.code}”: ${flag.label}`
    : `Source flag “${flag.code}”, not described by the source`;
}

/**
 * Legend of the distinct flags among `flags`, ordered by code: "b = break in time series; p = provisional".
 * Null when there are none.
 */
export function flagLegend(flags: Iterable<ValueFlag | null | undefined>): string | null {
  const byCode = new Map<string, ValueFlag>();
  for (const flag of flags) {
    if (flag) {
      byCode.set(flag.code, flag);
    }
  }
  if (byCode.size === 0) {
    return null;
  }
  return [...byCode.values()]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((f) => `${f.code} = ${f.described ? f.label : 'not described by the source'}`)
    .join('; ');
}
