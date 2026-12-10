import { TemporalResolution } from '../../interfaces/catalog';

/**
 * Periods as steps of a dataset's frequency (`temporalResolution`): which two published periods are consecutive and
 * which periods the frequency expects between two that are not. Used by "What changed" (a move only between
 * consecutive periods) and by every drawn series (a missing period is a gap, never a joined line; ADR-0080 idea 3).
 * A snapshot has no frequency, and a period shape the resolution does not have ("2023-11" in an annual dataset, a
 * 30-year window "1971-2000") expects nothing: no period is ever said to be missing there.
 */

/** A period as a step count in its frequency: [shape, step, end step of a range]; null when it has no frequency. */
type PeriodStep = readonly ['year' | 'range' | 'quarter' | 'month', number, number];

function periodStep(period: string, resolution: TemporalResolution): PeriodStep | null {
  switch (resolution) {
    case 'annual': {
      const year = /^(\d{4})$/.exec(period);
      if (year) {
        return ['year', Number(year[1]), Number(year[1])];
      }
      // A school or season year ("2024-2025"): the next one is "2025-2026".
      const range = /^(\d{4})-(\d{4})$/.exec(period);
      return range ? ['range', Number(range[1]), Number(range[2])] : null;
    }
    case 'quarterly': {
      const q = /^(\d{4})-Q([1-4])$/.exec(period);
      return q ? ['quarter', Number(q[1]) * 4 + Number(q[2]) - 1, 0] : null;
    }
    case 'monthly': {
      const m = /^(\d{4})-(\d{2})$/.exec(period);
      return m ? ['month', Number(m[1]) * 12 + Number(m[2]) - 1, 0] : null;
    }
    default:
      // A snapshot has no frequency: two snapshots are never "consecutive".
      return null;
  }
}

/** The period of a step (the inverse of `periodStep`). */
function stepPeriod(shape: PeriodStep[0], step: number): string {
  switch (shape) {
    case 'year':
      return String(step);
    case 'range':
      return `${step}-${step + 1}`;
    case 'quarter':
      return `${Math.floor(step / 4)}-Q${(step % 4) + 1}`;
    case 'month':
      return `${Math.floor(step / 12)}-${String((step % 12) + 1).padStart(2, '0')}`;
  }
}

/** Whether `b` is the period right after `a` in the dataset's frequency (2023 → 2024, Q4 2023 → Q1 2024, …). */
export function consecutivePeriods(a: string, b: string, resolution: TemporalResolution): boolean {
  const sa = periodStep(a, resolution);
  const sb = periodStep(b, resolution);
  return (
    !!sa &&
    !!sb &&
    sa[0] === sb[0] &&
    sb[1] - sa[1] === 1 &&
    (sa[0] !== 'range' || sb[2] - sa[2] === 1)
  );
}

/**
 * The periods the dataset's frequency expects strictly between `a` and `b` (oldest first): 2019 → 2022 gives 2020 and
 * 2021. Empty when they are consecutive, out of order, of different shapes, without a frequency, or ranges other than
 * one-year ones (a school year "2020-2021" expects "2021-2022" next; a 30-year window expects nothing).
 */
export function missingPeriods(a: string, b: string, resolution: TemporalResolution): string[] {
  const sa = periodStep(a, resolution);
  const sb = periodStep(b, resolution);
  if (!sa || !sb || sa[0] !== sb[0] || sb[1] - sa[1] < 2) {
    return [];
  }
  if (sa[0] === 'range' && (sa[2] - sa[1] !== 1 || sb[2] - sb[1] !== 1)) {
    return [];
  }
  const missing: string[] = [];
  for (let step = sa[1] + 1; step < sb[1]; step++) {
    missing.push(stepPeriod(sa[0], step));
  }
  return missing;
}
