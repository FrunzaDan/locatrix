import { GeoEntity, GeoLevel } from '../../../interfaces/geography';
import { matchNeighbours, MatchResult } from '../../../shared/analytics/groups-match';
import { SizeBanding, sizeBands } from '../../../shared/analytics/groups';
import { ancestorAt } from '../place-groups';
import { GroupRow } from './groups-grouping';

/** One group of the similar-places table. */
export interface MatchRow {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly n: number;
  readonly median: number | null;
  readonly aboveShare: number | null;
  readonly parents: number;
  readonly higherParents: number;
  /** The median difference as a fraction of the largest |median| of the groups, −1 … 1 (for the drawn line). */
  readonly drawn: number | null;
}

export interface MatchView {
  readonly result: MatchResult;
  readonly banding: SizeBanding;
  readonly rows: readonly MatchRow[];
}

/**
 * The similar-places reading of the groups as shown: the population fifths of the grouped places, each place's
 * parent at `parentLevel` (none: all in one), and each group's row. Null when no fifth can be drawn.
 */
export function buildMatch(
  rows: readonly GroupRow[],
  values: ReadonlyMap<string, number>,
  population: ReadonlyMap<string, number>,
  entity: (id: string) => GeoEntity | undefined,
  parentLevel: GeoLevel | null,
): MatchView | null {
  const banding = sizeBands(
    rows.flatMap((r) => r.ids),
    (id) => population.get(id),
  );
  if (banding.bands.length === 0) {
    return null;
  }
  const result = matchNeighbours({
    groups: rows.map((r) => ({ key: r.key, ids: r.ids })),
    value: (id) => values.get(id),
    parentOf: (id) => {
      const at = parentLevel ? ancestorAt(id, entity, parentLevel) : null;
      return at === id ? null : at;
    },
    bandOf: banding.bandOf,
  });
  const widest = Math.max(0, ...result.groups.map((g) => Math.abs(g.median ?? 0)));
  return {
    result,
    banding,
    rows: rows.map((r, i) => {
      const g = result.groups[i];
      return {
        key: r.key,
        label: r.label,
        color: r.color,
        n: g.n,
        median: g.median,
        aboveShare: g.aboveShare,
        parents: g.parents,
        higherParents: g.higherParents,
        drawn:
          g.median === null || widest === 0 ? (g.median === null ? null : 0) : g.median / widest,
      };
    }),
  };
}
