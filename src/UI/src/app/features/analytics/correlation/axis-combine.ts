import { IndicatorDefinition, IndicatorSensitivity } from '../../../interfaces/catalog';
import { isPercentUnit } from '../../../shared/analytics/value-view-difference';
import { placeCount } from './correlation-texts';

/**
 * A correlation axis computed in the browser from its indicator A and a second indicator B of the same level
 * (ADR-0092, ADR-0030): `minus` = A − B (one unit), `over` = A ÷ B, `share` = A ÷ B × 100. Pure functions: the values,
 * the label, the unit and the traits of the computed axis. Nothing here estimates or fills a value: a place lacking
 * either value has none, and B = 0 gives none for `over` and `share`.
 */

export const AXIS_OPS = ['minus', 'over', 'share'] as const;
export type AxisOp = (typeof AXIS_OPS)[number];

/** The formula of each operation, in symbols. */
export const COMBINE_FORMULAS: Readonly<Record<AxisOp, string>> = {
  minus: 'A − B',
  over: 'A ÷ B',
  share: 'A ÷ B × 100',
};

/** "over" → over; anything else → null. */
export function parseAxisOp(text: string | null | undefined): AxisOp | null {
  return AXIS_OPS.find((op) => op === text) ?? null;
}

/** A − B only for indicators of one unit (a difference of lei and people means nothing). */
export function mayMinus(a: { readonly unit: string }, b: { readonly unit: string }): boolean {
  return a.unit === b.unit;
}

/** The operations offered for A and B: `minus` only when the units match. */
export function opsFor(a: { readonly unit: string }, b: { readonly unit: string }): AxisOp[] {
  return AXIS_OPS.filter((op) => op !== 'minus' || mayMinus(a, b));
}

/** One place's computed value; null when it has no meaning (B = 0 for a ratio or share, a value not finite). */
export function combineValue(op: AxisOp, a: number, b: number): number | null {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return null;
  }
  switch (op) {
    case 'minus':
      return a - b;
    case 'over':
      return b === 0 ? null : a / b;
    case 'share':
      return b === 0 ? null : (a / b) * 100;
  }
}

/** The computed value of every place with both values, and how many were left out and why. */
export interface CombinedValues {
  readonly values: ReadonlyMap<string, number>;
  /** Places with a value of A or of B only. */
  readonly missing: number;
  /** Places whose B is 0 (`over` and `share` only). */
  readonly zeroBase: number;
}

/**
 * Combines A and B place by place. `skip` lists places left out for a reason already reported (coverage gaps,
 * ADR-0027): they count neither as missing nor as a zero base.
 */
export function combineValues(
  op: AxisOp,
  a: ReadonlyMap<string, number>,
  b: ReadonlyMap<string, number>,
  skip: ReadonlySet<string> = new Set(),
): CombinedValues {
  const values = new Map<string, number>();
  let missing = 0;
  let zeroBase = 0;
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    if (skip.has(id)) {
      continue;
    }
    const va = a.get(id);
    const vb = b.get(id);
    if (va === undefined || vb === undefined) {
      missing++;
      continue;
    }
    const v = combineValue(op, va, vb);
    if (v === null) {
      zeroBase++;
    } else {
      values.set(id, v);
    }
  }
  return { values, missing, zeroBase };
}

/** "A − B", "A ÷ B", "A as % of B" with the indicators' names. */
export function combinedName(op: AxisOp, a: string, b: string): string {
  switch (op) {
    case 'minus':
      return $localize`:Name of a correlation axis computed as A minus B; A and B are indicator names@@axisMaths.name.minus:${a}:a: − ${b}:b:`;
    case 'over':
      return $localize`:Name of a correlation axis computed as A divided by B; A and B are indicator names@@axisMaths.name.over:${a}:a: ÷ ${b}:b:`;
    case 'share':
      return $localize`:Name of a correlation axis computed as A as a percentage of B; A and B are indicator names@@axisMaths.name.share:${a}:a: as % of ${b}:b:`;
  }
}

/** The word for the unit of a ratio, after a value ("1.04 ratio"). */
export const RATIO_UNIT = $localize`:Unit of a correlation axis computed as one indicator divided by another, after a value such as 1.04@@axisMaths.unit.ratio:ratio`;

/** The unit of a difference of two percentages, as `formatDelta` writes it. */
const POINTS = $localize`:Abbreviation of "percentage points", after a change such as "−0.4 pp"@@core.format.percentagePoints:pp`;

/** A − B's unit: A's, but percentage points for two percentages ("% of area" gives "pp of area"). */
function differenceUnitOf(aUnit: string): string {
  return isPercentUnit(aUnit) ? `${POINTS}${aUnit.startsWith('% ') ? aUnit.slice(1) : ''}` : aUnit;
}

/** The unit of the computed axis: that of the difference, a ratio, or percent for a share. */
export function combinedUnit(op: AxisOp, aUnit: string): string {
  return op === 'minus' ? differenceUnitOf(aUnit) : op === 'share' ? 'percent' : RATIO_UNIT;
}

/**
 * Decimals of the computed values: A's for a difference, one for a share, and for a ratio as many as its typical size
 * needs (a median of 5,000 lei per person needs none, one of 1.04 voters per resident needs three).
 */
export function combinedDecimals(op: AxisOp, aDecimals: number, values: readonly number[]): number {
  if (op === 'minus') {
    return aDecimals;
  }
  if (op === 'share') {
    return 1;
  }
  const sorted = values.map(Math.abs).sort((x, y) => x - y);
  const median = sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : 1;
  return median >= 100 ? 0 : median >= 10 ? 1 : median >= 1 ? 2 : 3;
}

/** The order of restriction of sensitive data (ADR-0048): a justice note says the most, then identity, then civic. */
const SENSITIVITY_ORDER: readonly IndicatorSensitivity[] = ['justice', 'identity', 'civic'];

/** The most restrictive sensitivity of the two indicators; undefined when neither is sensitive. */
export function strictestSensitivity(
  a: IndicatorSensitivity | undefined,
  b: IndicatorSensitivity | undefined,
): IndicatorSensitivity | undefined {
  return SENSITIVITY_ORDER.find((s) => s === a || s === b);
}

/** A and B with their periods, as the label and the notes name them. */
export interface CombineParts {
  readonly op: AxisOp;
  readonly a: IndicatorDefinition;
  readonly b: IndicatorDefinition;
  readonly aPeriod: string;
  readonly bPeriod: string;
}

/**
 * The computed axis as an indicator, so every part of the panel (label, reading, colours, notes, hover card) reads it
 * like a published one: its name is the formula with both names, its unit and decimals those of the result, its
 * sensitivity the most restrictive of A's and B's (ADR-0048), no direction (no better side is claimed for a computed
 * value), modelled when either is, the money basis of A for a difference or a ratio. Its id names no published
 * indicator, so nothing looks up a published value (such as a national one) for it.
 */
export function combinedIndicator(
  parts: CombineParts,
  values: readonly number[],
  formulaText: string,
): IndicatorDefinition {
  const { op, a, b } = parts;
  const sensitivity = strictestSensitivity(a.sensitivity, b.sensitivity);
  const modelled = a.kind === 'modelled' ? a : b.kind === 'modelled' ? b : null;
  const moneyBasis = op === 'share' ? undefined : (a.moneyBasis ?? b.moneyBasis);
  return {
    id: `${a.id}~${op}~${b.id}`,
    name: combinedName(op, a.name, b.name),
    unit: combinedUnit(op, a.unit),
    aggregation: 'none',
    decimals: combinedDecimals(op, a.decimals, values),
    derivedLevels: [...new Set([...a.derivedLevels, ...b.derivedLevels])],
    formula: formulaText,
    ...(sensitivity ? { sensitivity } : {}),
    ...(modelled ? { kind: modelled.kind, scenario: modelled.scenario } : {}),
    ...(moneyBasis ? { moneyBasis } : {}),
  };
}

/** "Computed in the browser: Voters (2024) ÷ Population (2021), for each place." */
export function combinedFormulaText(
  parts: CombineParts,
  formatPeriod: (p: string) => string,
): string {
  const a = `${parts.a.name} (${formatPeriod(parts.aPeriod)})`;
  const b = `${parts.b.name} (${formatPeriod(parts.bPeriod)})`;
  const formula =
    parts.op === 'share' ? `${combinedName('over', a, b)} × 100` : combinedName(parts.op, a, b);
  return $localize`:How a computed correlation axis is made; formula such as Voters (2024) ÷ Population (2021)@@axisMaths.formula:Computed in the browser from published values: ${formula}:formula:, for each place.`;
}

/**
 * The axis's label with periods: one period said once when A and B share it ("A ÷ B (2021)"), else each with its own
 * ("A (2024) ÷ B (2021)").
 */
export function combinedAxisLabel(
  parts: CombineParts,
  formatPeriod: (p: string) => string,
): string {
  if (parts.aPeriod === parts.bPeriod) {
    return `${combinedName(parts.op, parts.a.name, parts.b.name)} (${formatPeriod(parts.aPeriod)})`;
  }
  return combinedName(
    parts.op,
    `${parts.a.name} (${formatPeriod(parts.aPeriod)})`,
    `${parts.b.name} (${formatPeriod(parts.bPeriod)})`,
  );
}

/** The hover card's line under a computed value: "Computed from Voters, 1,234 (2024), and Population, 1,100 (2021)". */
export function combineInputsText(
  a: { readonly name: string; readonly value: string; readonly period: string },
  b: { readonly name: string; readonly value: string; readonly period: string },
): string {
  const an = a.name;
  const av = a.value;
  const ap = a.period;
  const bn = b.name;
  const bv = b.value;
  const bp = b.period;
  return $localize`:Hover card line under a value computed from two indicators A and B; their names, published values and periods@@axisMaths.hover.inputs:Computed from ${an}:a:, ${av}:aValue: (${ap}:aPeriod:), and ${bn}:b:, ${bv}:bValue: (${bp}:bPeriod:)`;
}

/** The places left out of a computed axis, in words; null when none. */
export function combineExclusionText(missing: number, zeroBase: number): string | null {
  if (missing === 0 && zeroBase === 0) {
    return null;
  }
  const m = placeCount(missing);
  const z = placeCount(zeroBase);
  if (zeroBase === 0) {
    return $localize`:Hint under a computed correlation axis; places lacking A or B have no value; n such as 3 places@@axisMaths.leftOut.missing:Left out: ${m}:n: with only one of the two values.`;
  }
  if (missing === 0) {
    return $localize`:Hint under a computed correlation axis; places where B is 0 have no ratio or share; n such as 3 places@@axisMaths.leftOut.zero:Left out: ${z}:n: where B is 0.`;
  }
  return $localize`:Hint under a computed correlation axis; places lacking a value, and places where B is 0; each such as 3 places@@axisMaths.leftOut.both:Left out: ${m}:missing: with only one of the two values, ${z}:zero: where B is 0.`;
}

/** A period's position in time, for {@link nearestPeriod}: "2024" → 2024, "2024-07" → 2024.5, "2024-Q3" → 2024.5. */
function periodTime(period: string): number | null {
  const m = /^(\d{4})(?:-(Q)?(\d{1,2}))?/.exec(period);
  if (!m) {
    return null;
  }
  const year = Number(m[1]);
  if (m[3] === undefined) {
    return year;
  }
  const part = Number(m[3]);
  return m[2] ? year + (part - 1) / 4 : year + (part - 1) / 12;
}

/**
 * The period of B to set against A's `target`: the same one when B has it, else the nearest in time (the earlier of
 * two equally near); null when B has none. `periods` in any order.
 */
export function nearestPeriod(
  periods: readonly string[],
  target: string | null | undefined,
): string | null {
  if (periods.length === 0) {
    return null;
  }
  if (target && periods.includes(target)) {
    return target;
  }
  const t = target ? periodTime(target) : null;
  const sorted = [...periods].sort();
  if (t === null) {
    return sorted.at(-1) ?? null;
  }
  let best: string | null = null;
  let distance = Infinity;
  for (const p of sorted) {
    const time = periodTime(p);
    const d = time === null ? Infinity : Math.abs(time - t);
    if (d < distance) {
      best = p;
      distance = d;
    }
  }
  return best ?? sorted.at(-1) ?? null;
}
