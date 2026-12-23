import { IndicatorOption } from '../../../interfaces/catalog';
import { GeoEntity, GeoLevel } from '../../../interfaces/geography';
import { unrankedCodes } from '../../../shared/analytics/coverage-gaps';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import { RankHistory, rankHistory, RankInput } from '../../../shared/analytics/rank-history';
import { breakCodes } from '../../../shared/analytics/series-breaks';
import { rankDirection } from '../../../shared/indicators/indicator-traits';

/** Entity ids of each level: the places a compared place is ranked among. */
export function peersByLevel(entities: readonly GeoEntity[]): Map<GeoLevel, string[]> {
  const map = new Map<GeoLevel, string[]>();
  for (const e of entities) {
    const list = map.get(e.level);
    if (list) {
      list.push(e.id);
    } else {
      map.set(e.level, [e.id]);
    }
  }
  return map;
}

/** Each compared place's rank per period, among the places of its level (same rules as the place page). */
export function compareRankHistory(
  option: IndicatorOption,
  index: ObservationIndex,
  selection: readonly string[],
  peers: ReadonlyMap<GeoLevel, string[]>,
  entity: (id: string) => GeoEntity | undefined,
): readonly RankHistory[] {
  const inputs: RankInput[] = selection.flatMap((id) => {
    const level = entity(id)?.level;
    const list = level ? peers.get(level) : undefined;
    // The only place of its level (the country) has no one to be ranked among: "rank 1 of 1" says nothing.
    return list && list.length > 1 ? [{ id, peers: list }] : [];
  });
  return rankHistory(
    index,
    option.indicator.id,
    inputs,
    rankDirection(option.indicator),
    unrankedCodes(option.dataset),
    breakCodes(option.dataset),
  ).filter((h) => h.points.length > 0);
}
