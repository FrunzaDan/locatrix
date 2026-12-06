import { GeoEntity, GeoLevel } from '../../interfaces/geography';

/**
 * Groups of places by an ancestor (wave 19 phase 0, shared by the Groups tab and the correlation tabs' within-group
 * check): each place's ancestor at `groupLevel`, found by walking `parentId`. Places without one at that level are
 * left out and returned in `ungrouped`, never put in a group of their own.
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
  const seen = new Set<string>();
  let current = entity(id);
  while (current && !seen.has(current.id)) {
    if (current.level === level) {
      return current.id;
    }
    seen.add(current.id);
    current = current.parentId ? entity(current.parentId) : undefined;
  }
  return null;
}

/**
 * The level of the places' direct parents that most of them share (counties for municipalities, regions for
 * counties); null when none has a parent below the country. `levels` is the catalog's order, coarsest first, and
 * breaks ties toward the finer level.
 */
export function parentLevelOf(
  ids: readonly string[],
  entity: (id: string) => GeoEntity | undefined,
  levels: readonly GeoLevel[],
): GeoLevel | null {
  const counts = new Map<GeoLevel, number>();
  for (const id of ids) {
    const parentId = entity(id)?.parentId;
    const parent = parentId ? entity(parentId) : undefined;
    if (parent && parent.level !== 'country') {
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
