import { GeoEntity, GeoLevel } from '../../interfaces/geography';

/**
 * Groups of places by an ancestor (wave 19 phase 0, shared by the Groups tab and the correlation tabs' within-group
 * check): each place's ancestor at `groupLevel`, found by walking `parentId` and `memberOf` (a county's parent is the
 * country, its region is in `memberOf`). Places without one at that level are left out and returned in `ungrouped`,
 * never put in a group of their own.
 */
export interface PlaceGroups {
  /** Ancestor id → the ids of its places, in the order given. */
  readonly groups: ReadonlyMap<string, readonly string[]>;
  readonly ungrouped: readonly string[];
}

export function groupByAncestor(
  ids: readonly string[],
  entity: (id: string) => GeoEntity | undefined,
  groupLevel: GeoLevel,
): PlaceGroups {
  const groups = new Map<string, string[]>();
  const ungrouped: string[] = [];
  for (const id of ids) {
    const ancestor = ancestorAt(id, entity, groupLevel);
    if (ancestor === null) {
      ungrouped.push(id);
      continue;
    }
    const members = groups.get(ancestor);
    if (members) {
      members.push(id);
    } else {
      groups.set(ancestor, [id]);
    }
  }
  return { groups, ungrouped };
}

/** The id of the place's ancestor at `level` (the place itself when it is at that level); null when none. */
export function ancestorAt(
  id: string,
  entity: (id: string) => GeoEntity | undefined,
  level: GeoLevel,
): string | null {
  // Nearest first: a Set also yields what is added while it is read, and holds each place once.
  const line = new Set([id]);
  for (const at of line) {
    const place = entity(at);
    if (place?.level === level) {
      return place.id;
    }
    for (const container of place ? containers(place) : []) {
      line.add(container);
    }
  }
  return null;
}

/** The coarser places the geography gives a place directly: its parent, then those of `memberOf`. */
function containers(place: GeoEntity): readonly string[] {
  return [...(place.parentId ? [place.parentId] : []), ...(place.memberOf ?? [])];
}

/**
 * The level of the larger places right above that most of the places share: the parent, or where the parent is the
 * country the one in `memberOf` (counties for municipalities, regions for counties); null when there is none below the
 * country. `levels` is the catalog's order, coarsest first, and breaks ties toward the finer level.
 */
export function parentLevelOf(
  ids: readonly string[],
  entity: (id: string) => GeoEntity | undefined,
  levels: readonly GeoLevel[],
): GeoLevel | null {
  const counts = new Map<GeoLevel, number>();
  for (const id of ids) {
    const place = entity(id);
    const parent = (place ? containers(place) : [])
      .map(entity)
      .find((p) => p !== undefined && p.level !== 'country');
    if (parent) {
      counts.set(parent.level, (counts.get(parent.level) ?? 0) + 1);
    }
  }
  let best: GeoLevel | null = null;
  for (const [level, count] of counts) {
    const bestCount = best ? (counts.get(best) ?? 0) : -1;
    if (
      count > bestCount ||
      (count === bestCount && levels.indexOf(level) > levels.indexOf(best!))
    ) {
      best = level;
    }
  }
  return best;
}
