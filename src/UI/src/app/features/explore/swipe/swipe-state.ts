import { IndicatorRef } from '../../../interfaces/catalog';

/**
 * Explore's swipe map (UX wave 6, ADR-0080): two maps on top of each other, the top one clipped at a divider. The left
 * side shows an earlier period of the indicator (one colour scale over both sides) or another indicator of the same
 * period and level (each side its own scale). In the address: `swipe=<period>` or `swipe=<dataset>.<indicator>`, and
 * `split=<percent>` (where the divider stands; 50, the default, is left out). Pure helpers, no Angular.
 */
export type SwipeChoice =
  | { readonly kind: 'period'; readonly period: string }
  | { readonly kind: 'indicator'; readonly ref: IndicatorRef };

/** Where the divider stands when the link names none: in the middle. */
export const DEFAULT_SPLIT = 50;

/** How far the arrow keys move the divider (percent of the map's width); Page Up/Down move it ten times as far. */
export const SPLIT_STEP = 1;

/** The comparison a link names (`swipe`); null when none, or when it is malformed. */
export function parseSwipe(raw: string | null | undefined): SwipeChoice | null {
  const value = raw?.trim();
  if (!value) {
    return null;
  }
  const dot = value.indexOf('.');
  if (dot < 0) {
    return { kind: 'period', period: value };
  }
  const datasetId = value.slice(0, dot);
  const indicatorId = value.slice(dot + 1);
  // Dataset and indicator ids hold no dot (the catalog's ids are words joined by hyphens or underscores).
  return datasetId && indicatorId && !indicatorId.includes('.')
    ? { kind: 'indicator', ref: { datasetId, indicatorId } }
    : null;
}

/** The `swipe` query value of a comparison; null (left out) when there is none. */
export function swipeQuery(choice: SwipeChoice | null): string | null {
  if (!choice) {
    return null;
  }
  return choice.kind === 'period'
    ? choice.period
    : `${choice.ref.datasetId}.${choice.ref.indicatorId}`;
}

/** Whether two comparisons are the same (a `computed` equality). */
export function sameSwipe(a: SwipeChoice | null, b: SwipeChoice | null): boolean {
  return swipeQuery(a) === swipeQuery(b);
}

/** A divider position kept between 0 and 100, to one decimal. */
export function clampSplit(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SPLIT;
  }
  return Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
}

/** Where the divider stands for a link's `split`; the middle when it names none or something that is no number. */
export function parseSplit(raw: string | null | undefined): number {
  const value = raw?.trim();
  if (!value || !/^\d+(\.\d+)?$/.test(value)) {
    return DEFAULT_SPLIT;
  }
  return clampSplit(Number(value));
}

/** The `split` query value of a divider position: null (left out) in the middle. */
export function splitQuery(split: number): string | null {
  const value = clampSplit(split);
  return value === DEFAULT_SPLIT ? null : String(value);
}

/** The CSS clip of the top (left) map: everything right of the divider is cut away. */
export function clipInset(split: number): string {
  return `inset(0 ${clampSplit(100 - clampSplit(split))}% 0 0)`;
}

/** The divider position under a pointer at `clientX` over a box starting at `left` and `width` pixels wide. */
export function splitAt(clientX: number, left: number, width: number): number {
  return width > 0 ? clampSplit(((clientX - left) / width) * 100) : DEFAULT_SPLIT;
}

/**
 * Where a key moves the divider (the slider pattern): arrows by {@link SPLIT_STEP}, Page Up/Down by ten steps, Home to
 * the left edge, End to the right one; null for any other key.
 */
export function splitAfterKey(key: string, split: number): number | null {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return clampSplit(split - SPLIT_STEP);
    case 'ArrowRight':
    case 'ArrowUp':
      return clampSplit(split + SPLIT_STEP);
    case 'PageDown':
      return clampSplit(split - 10 * SPLIT_STEP);
    case 'PageUp':
      return clampSplit(split + 10 * SPLIT_STEP);
    case 'Home':
      return 0;
    case 'End':
      return 100;
    default:
      return null;
  }
}

/** The periods before `current` among `periods` (latest first, as the period select lists them), latest first. */
export function earlierPeriods(
  periods: readonly string[],
  current: string | null | undefined,
): string[] {
  const at = current ? periods.indexOf(current) : -1;
  return at < 0 ? [] : periods.slice(at + 1);
}

/**
 * The period the left side shows: the one asked for when it is earlier than the period shown, else the earliest one
 * (the widest look back); null when there is no earlier period.
 */
export function comparePeriod(
  earlier: readonly string[],
  asked: string | null | undefined,
): string | null {
  if (asked && earlier.includes(asked)) {
    return asked;
  }
  return earlier.at(-1) ?? null;
}
