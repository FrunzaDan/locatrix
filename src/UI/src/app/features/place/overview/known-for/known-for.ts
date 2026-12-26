import { isRate } from '../../../../shared/indicators/indicator-traits';
import type { SectionView, StandOutView } from '../../place-page.views';
import { distinct, sectionRows } from '../place-overview';

/** How many facts open a place's Overview. */
export const KNOWN_FOR = 3;
/** A value older than this many years does not open the page; it stays under Stands out. */
const RECENT_YEARS = 3;

/**
 * The first facts of a place, picked from what already stands out there: the most extreme shares and rates (a total only
 * says how big the place is) of the last years, on the high side, one for each category. Nothing where lower is better
 * (deaths, unemployment): a page opens neither with what is worst in a place nor with a rare illness it has little of.
 * Nothing is computed; every fact is also in the Stands out tab and in its category's.
 */
export function knownFor(
  standOuts: readonly StandOutView[],
  sections: readonly SectionView[],
  thisYear: number,
): StandOutView[] {
  const categoryOf = new Map(
    sections.flatMap((s) => sectionRows(s).map((view) => [view, s.id] as const)),
  );
  const extreme = (s: StandOutView): number => s.view.meter ?? 0;
  const fit = standOuts
    .filter(({ view }) => {
      const { indicator } = view.row;
      const year = Number(/^\d{4}/.exec(view.latest?.period ?? '')?.[0]);
      return (
        isRate(indicator) &&
        indicator.aggregation !== 'sum' &&
        indicator.direction !== 'lower-is-better' &&
        (view.meter ?? 0) >= 0.5 &&
        // A flagged value needs its explanation first.
        !view.flag &&
        thisYear - year <= RECENT_YEARS
      );
    })
    .sort((a, b) => extreme(b) - extreme(a));
  const byView = new Map(fit.map((s) => [s.view, s] as const));
  const used = new Set<string>();
  return distinct(fit.map((s) => s.view))
    .filter((view) => {
      const category = categoryOf.get(view);
      if (!category || used.has(category)) {
        return false;
      }
      used.add(category);
      return true;
    })
    .slice(0, KNOWN_FOR)
    .map((view) => byView.get(view)!);
}
