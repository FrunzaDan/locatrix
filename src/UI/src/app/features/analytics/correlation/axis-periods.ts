import { defaultPeriod, isModelled } from '../../../core/data/indicator-kind';
import { IndicatorOption } from '../../../interfaces/catalog';
import { closestPair, closestTo } from '../../../shared/analytics/closest-years';
import { Choice, resolveChoice } from '../analytics-url-state';

/** What decides an axis's period: what the link asked for and what the indicator has at the level. */
export interface AxisPeriods {
  readonly requested: string | undefined;
  /** Latest first. */
  readonly periods: readonly string[];
  readonly option: IndicatorOption | undefined;
  /** The dataset's periods could not be read. */
  readonly failed: boolean;
  /** They are still being read. */
  readonly pending: boolean;
}

export function axisPeriods(
  requested: string | undefined,
  periods: readonly string[],
  option: IndicatorOption | undefined,
  outline: { error(): unknown; isLoading(): boolean },
): AxisPeriods {
  const failed = !!outline.error();
  return {
    requested,
    periods,
    option,
    failed,
    pending: !!option && !failed && periods.length === 0 && outline.isLoading(),
  };
}

/**
 * An axis's period: the requested one when the indicator has it, else a default that sets it at the closest year to the
 * axes it is compared with (ADR-0101): to their own periods where they are settled (asked for, or modelled), else the
 * closest years the two have. No default while another axis's periods are still read, so the view does not open at one
 * year and jump to another.
 */
export function axisPeriod(axis: AxisPeriods, others: readonly AxisPeriods[]): Choice<string> {
  if (axis.failed) {
    // Without observations nothing can be checked: keep the request so the link survives a failed load.
    return { value: axis.requested ?? null, rejected: null };
  }
  const settled = settledPeriod(axis);
  if (settled) {
    return resolveChoice(axis.requested, axis.periods, settled);
  }
  if (others.some((o) => o.pending)) {
    return { value: null, rejected: null };
  }
  return resolveChoice(
    axis.requested,
    axis.periods,
    closest(axis, others) ?? axis.periods[0] ?? null,
  );
}

/** The period an axis has whatever it is compared with. */
function settledPeriod({ requested, periods, option }: AxisPeriods): string | null {
  return requested && periods.includes(requested)
    ? requested
    : isModelled(option?.indicator)
      ? (defaultPeriod(periods, option?.indicator, periods[0]) ?? null)
      : null;
}

function closest(axis: AxisPeriods, others: readonly AxisPeriods[]): string | null {
  const known = others.filter((o) => o.periods.length > 0);
  if (known.length === 0) {
    return null;
  }
  const settled = known.flatMap((o) => settledPeriod(o) ?? []);
  if (settled.length > 0) {
    return closestTo(axis.periods, newest(settled));
  }
  if (known.length === 1) {
    return closestPair(axis.periods, known[0].periods)?.x ?? null;
  }
  // A third axis comes to the years of the first two.
  const pair = closestPair(known[0].periods, known[1].periods);
  return pair && closestTo(axis.periods, newest([pair.x, pair.y]));
}

function newest(periods: readonly string[]): string {
  return periods.reduce((a, b) => (b > a ? b : a));
}
