import { TimetableStopsArtifact } from '../../../interfaces/timetable-stops';

/** The stop index as a page holds it: the file, still loading, or not to be had (failed or not published). */
export type TimetableStopsState = TimetableStopsArtifact | 'loading' | 'unavailable';

/**
 * How many rail stations of the timetable lie in the given places, counted where the stations are placed: the index's
 * lowest level (a station's own place). A higher level's totals are not read, so a place counts only the stations the
 * departures list can find through it.
 */
export function railStationsIn(
  index: TimetableStopsArtifact,
  placeIds: ReadonlySet<string>,
): number {
  const placed = index.levels[0]?.places ?? [];
  return placed.filter((p) => placeIds.has(p.id)).reduce((sum, p) => sum + p.rail, 0);
}

/**
 * Whether the place's details offer "Show departures" (rail): only where the list can find a station, that is where
 * the stop index counts a rail station in the place or a place inside it (`placeIds`, through the app's parent links
 * and the geography's `memberOf`, so a region finds its counties' stations). Nothing while the index loads;
 * without an index (not published or failed to load) always, as before the index existed.
 */
export function offersDepartures(
  state: TimetableStopsState,
  placeIds: ReadonlySet<string>,
): boolean {
  if (state === 'loading') {
    return false;
  }
  if (state === 'unavailable') {
    return true;
  }
  return railStationsIn(state, placeIds) > 0;
}
