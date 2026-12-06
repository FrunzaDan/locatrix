/**
 * Values Locatrix computes in the browser from published values (ADR-0030). Every function here takes values as
 * published and applies one fixed formula; callers mark the result as computed wherever it is shown or downloaded
 * (label, tooltip, reading, CSV notes) and carry the inputs' flags. Nothing here invents, estimates or fills a value.
 */

/** The formula of {@link percentChange}, in symbols (a = the earlier value, b = the later one). */
export const PERCENT_CHANGE_FORMULA = '(b − a) / a × 100';

/**
 * % change from `a` (the earlier period's published value) to `b` (the later one): (b − a) / a × 100. Null when the
 * base is 0 or below, where a percentage has no meaning (a change from nothing, or across a sign).
 */
export function percentChange(a: number, b: number): number | null {
  return a > 0 && Number.isFinite(a) && Number.isFinite(b) ? ((b - a) / a) * 100 : null;
}

/** The % change of each place between two periods, and how many places were left out and why. */
export interface PercentChanges {
  /** Place id → % change, for places with both values and a base above 0. */
  readonly values: ReadonlyMap<string, number>;
  /** Places with a value in only one of the two periods. */
  readonly missing: number;
  /** Places whose earlier value is 0 or below. */
  readonly nonPositiveBase: number;
}

/**
 * The % change of every place that has a value in both periods. `skip` lists places left out for another reason
 * already reported (coverage gaps, ADR-0027): they count neither as missing nor as a zero base.
 */
export function percentChanges(
  from: ReadonlyMap<string, number>,
  to: ReadonlyMap<string, number>,
  skip: ReadonlySet<string> = new Set(),
): PercentChanges {
  const values = new Map<string, number>();
  let missing = 0;
  let nonPositiveBase = 0;
  for (const id of new Set([...from.keys(), ...to.keys()])) {
    if (skip.has(id)) {
      continue;
    }
    const a = from.get(id);
    const b = to.get(id);
    if (a === undefined || b === undefined) {
      missing++;
      continue;
    }
    const change = percentChange(a, b);
    if (change === null) {
      nonPositiveBase++;
    } else {
      values.set(id, change);
    }
  }
  return { values, missing, nonPositiveBase };
}
