import { FindCondition, FindOp } from './find-query';

/**
 * How the Find places page tests the conditions (UX wave 7, ADR-0080), pure and tested: every number is a published
 * value of the indicator's latest period at the level (coverage gaps left out), the country's or the parent's
 * published value, or a cut-off between published values. Nothing is computed into a new figure.
 */

/** One indicator's published values at the level, as the page loaded them. */
export interface IndicatorValues {
  /** The latest period with a value at the level. */
  readonly period: string;
  /** Each place's measured value (coverage gaps left out, ADR-0027). */
  readonly values: ReadonlyMap<string, number>;
  /** The country's published value of the period; undefined when the source has none. */
  readonly countryValue: number | undefined;
  /** A place's published value of the period (a parent's); undefined when it has none. */
  readonly valueOf: (placeId: string) => number | undefined;
}

/** A place of the level with its parent (a municipality's county). */
export interface FindPlace {
  readonly id: string;
  readonly parentId?: string;
}

/**
 * The cut-off of the highest (`top`) or lowest (`bottom`) tenth: the value of the ⌈n/10⌉-th place from that end, so a
 * place is in the tenth when its value is at least (at most) it; ties at the cut are in. Undefined without values.
 */
export function tenthCutoff(values: Iterable<number>, side: 'top' | 'bottom'): number | undefined {
  const sorted = [...values].filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length === 0) {
    return undefined;
  }
  const k = Math.ceil(sorted.length / 10);
  return side === 'top' ? sorted[sorted.length - k] : sorted[k - 1];
}

/** Whether `value` passes the test against `threshold`. */
export function passes(op: FindOp, value: number, threshold: number): boolean {
  switch (op) {
    case 'gt':
    case 'gt-country':
    case 'gt-parent':
      return value > threshold;
    case 'lt':
    case 'lt-country':
    case 'lt-parent':
      return value < threshold;
    case 'top-tenth':
      return value >= threshold;
    case 'bottom-tenth':
      return value <= threshold;
  }
}

/**
 * What a place's value is tested against: one number for every place (the reader's number, the country's value, a
 * tenth's cut-off), or each place's parent's value; undefined when the number is not published (no country value).
 */
export type ConditionTest =
  { readonly kind: 'fixed'; readonly threshold: number | undefined } | { readonly kind: 'parent' };

export function conditionTest(condition: FindCondition, data: IndicatorValues): ConditionTest {
  switch (condition.op) {
    case 'gt':
    case 'lt':
      return { kind: 'fixed', threshold: condition.value };
    case 'gt-country':
    case 'lt-country':
      return { kind: 'fixed', threshold: data.countryValue };
    case 'gt-parent':
    case 'lt-parent':
      return { kind: 'parent' };
    case 'top-tenth':
      return { kind: 'fixed', threshold: tenthCutoff(data.values.values(), 'top') };
    case 'bottom-tenth':
      return { kind: 'fixed', threshold: tenthCutoff(data.values.values(), 'bottom') };
  }
}

/**
 * Whether the place meets the condition: true or false, or null when it cannot be told (the place has no value, or
 * the number it is tested against is not published).
 */
export function outcome(
  condition: FindCondition,
  test: ConditionTest,
  data: IndicatorValues,
  place: FindPlace,
): boolean | null {
  const value = data.values.get(place.id);
  const threshold =
    test.kind === 'fixed'
      ? test.threshold
      : place.parentId
        ? data.valueOf(place.parentId)
        : undefined;
  return value === undefined || threshold === undefined
    ? null
    : passes(condition.op, value, threshold);
}

/** The result of a search: each place's outcome over all conditions, and per condition. */
export interface FindResult {
  /** The places meeting every condition, in the order given. */
  readonly matches: readonly string[];
  /** Per place: true (meets all), false (fails at least one), null (no failure, but a value missing). */
  readonly outcomes: ReadonlyMap<string, boolean | null>;
  /** The places that cannot be told (outcome null), in the order given. */
  readonly unknown: readonly string[];
  /** Per condition, how many places meet it on its own. */
  readonly metAlone: readonly number[];
  /** Per condition, how many places would meet all the other conditions (the search without it). */
  readonly withoutIt: readonly number[];
}

/**
 * Tests every place against every condition (`data[i]` holds condition `i`'s indicator). A place meets the search when
 * it meets each condition; it fails as soon as one condition says false; otherwise a missing value leaves it unknown. Without conditions every
 * place meets it (a search by distance alone).
 */
export function findPlaces(
  places: readonly FindPlace[],
  conditions: readonly FindCondition[],
  data: readonly IndicatorValues[],
): FindResult {
  const tests = conditions.map((c, i) => conditionTest(c, data[i]));
  const matches: string[] = [];
  const unknown: string[] = [];
  const outcomes = new Map<string, boolean | null>();
  const metAlone = conditions.map(() => 0);
  const withoutIt = conditions.map(() => 0);
  for (const place of places) {
    const each = conditions.map((c, i) => outcome(c, tests[i], data[i], place));
    each.forEach((o, i) => {
      if (o === true) {
        metAlone[i]++;
      }
    });
    each.forEach((_, i) => {
      if (conditions.length > 1 && each.every((o, j) => j === i || o === true)) {
        withoutIt[i]++;
      }
    });
    const all = each.includes(false) ? false : each.every((o) => o === true) ? true : null;
    outcomes.set(place.id, all);
    if (all === true) {
      matches.push(place.id);
    } else if (all === null) {
      unknown.push(place.id);
    }
  }
  return { matches, outcomes, unknown, metAlone, withoutIt };
}

/**
 * The condition that leaves out the most places (the fewest meet it on its own; the first of equals), with how many
 * meet it and how many would match without it; null without conditions.
 */
export function mostRestrictive(
  result: Pick<FindResult, 'metAlone' | 'withoutIt'>,
): { readonly index: number; readonly met: number; readonly without: number | null } | null {
  if (result.metAlone.length === 0) {
    return null;
  }
  let index = 0;
  result.metAlone.forEach((n, i) => {
    if (n < result.metAlone[index]) {
      index = i;
    }
  });
  return {
    index,
    met: result.metAlone[index],
    without: result.metAlone.length > 1 ? result.withoutIt[index] : null,
  };
}

/** A sort of the results table: by name, by parent, by distance, or by a condition's value (its index). */
export type FindSortKey = 'name' | 'parent' | 'distance' | number;

/** A row of the results table, as sorted. */
export interface SortableRow {
  readonly name: string;
  readonly parentName: string;
  readonly values: readonly (number | undefined)[];
  /** How far it is from the place searched around, in km; undefined without one. */
  readonly km?: number;
}

/**
 * The rows sorted by `key` (`compare` orders names, e.g. `ContentStore.byName`); places without a value go last either
 * way; equal keys keep the name order.
 */
export function sortRows<T extends SortableRow>(
  rows: readonly T[],
  key: FindSortKey,
  descending: boolean,
  compare: (a: string, b: string) => number,
): T[] {
  const sign = descending ? -1 : 1;
  const byName = (a: T, b: T) => compare(a.name, b.name);
  return [...rows].sort((a, b) => {
    if (key === 'name') {
      return sign * byName(a, b);
    }
    if (key === 'parent') {
      return sign * compare(a.parentName, b.parentName) || byName(a, b);
    }
    const x = key === 'distance' ? a.km : a.values[key];
    const y = key === 'distance' ? b.km : b.values[key];
    if (x === undefined || y === undefined) {
      return x === y ? byName(a, b) : x === undefined ? 1 : -1;
    }
    return sign * (x - y) || byName(a, b);
  });
}
