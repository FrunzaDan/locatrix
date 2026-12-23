import { RankPoint } from '../../../shared/analytics/rank-history';

/** Which way the page's content travelled when a tab was chosen: from the right (a later tab), the left, or no travel. */
export type TabTravel = 'from-right' | 'from-left' | 'none';

/** The way content slides in when the tab changes from `previous` to `next` (indexes); none for a first show or no change. */
export function tabTravel(previous: number | null, next: number): TabTravel {
  if (previous === null || previous === next) return 'none';
  return next > previous ? 'from-right' : 'from-left';
}

/** The enter class of a tab's content: it slides in the direction of travel, else it fades. */
export function tabEnterClass(travel: TabTravel): string {
  return travel === 'from-right'
    ? 'lx-enter-right'
    : travel === 'from-left'
      ? 'lx-enter-left'
      : 'lx-enter-fade';
}

/**
 * The step of each rank against the place's previous ranked period: places gained (positive, up the table towards
 * rank 1), lost (negative) or 0. The first ranked period has no step, so it is absent. Direction only: whether a step is
 * better is the indicator's direction's job, not this function's.
 */
export function rankSteps(points: readonly RankPoint[]): ReadonlyMap<string, number> {
  const steps = new Map<string, number>();
  for (let i = 1; i < points.length; i++) {
    // No step across a break in the series (ADR-0106).
    if (!points[i].changed) {
      steps.set(points[i].period, points[i - 1].rank - points[i].rank);
    }
  }
  return steps;
}
