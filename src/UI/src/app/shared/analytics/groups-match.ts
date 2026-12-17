/**
 * The Analytics "Groups" tab's matched-neighbour reading (relations wave, agent G): each place is compared with the
 * places of the same parent (county) and the same population fifth that are NOT in its own group, so a group's lead
 * is not just the size or the region its places happen to have. Pure functions; the panel words the results. Nothing
 * here orders groups by their values (ADR-0048). A difference is a place's value minus the median of its reference
 * places; it describes places, never people, and is not an effect of the grouping.
 */
import { quantile } from './groups';

/** A place needs at least this many reference places (same parent, same fifth, other groups) to get a difference. */
export const MIN_REFERENCE = 3;

/** A parent needs at least this many places of the group with a difference to count in "higher in k of m parents". */
export const MIN_PARENT_PLACES = 3;

/** What the matching needs. */
export interface MatchInput {
  /** The groups as shown (the folded "Other" group included, as one group). */
  readonly groups: readonly { readonly key: string; readonly ids: readonly string[] }[];
  /** A place's value; undefined for none. */
  readonly value: (id: string) => number | undefined;
  /** A place's parent id; null for none (a level without parents puts all places in one parent). */
  readonly parentOf: (id: string) => string | null;
  /** Place id → population-fifth index (places without one are left out and counted). */
  readonly bandOf: ReadonlyMap<string, number>;
  readonly minReference?: number;
}

/** One place's reading. `reference` and `difference` are null when it had too few reference places. */
export interface PlaceMatch {
  readonly id: string;
  readonly group: string;
  readonly parent: string | null;
  readonly band: number;
  /** How many reference places it was compared with. */
  readonly references: number;
  readonly reference: number | null;
  readonly difference: number | null;
}

/** One group's reading. */
export interface GroupMatch {
  readonly key: string;
  /** Places of the group with a value. */
  readonly places: number;
  /** Of them, those with a matched difference. */
  readonly n: number;
  /** Places of the group left without a difference: too few reference places, or no population fifth. */
  readonly without: number;
  /** The median of the matched differences; null for none. */
  readonly median: number | null;
  /** Places above their reference (difference > 0), and their share of `n`; null for none. */
  readonly above: number;
  readonly aboveShare: number | null;
  /** Parents where the group has at least `MIN_PARENT_PLACES` places with a difference, and how many of them have a
   * positive median difference ("higher in k of m parents"). */
  readonly parents: number;
  readonly higherParents: number;
}

export interface MatchResult {
  readonly places: ReadonlyMap<string, PlaceMatch>;
  readonly groups: readonly GroupMatch[];
  /** Places with a value but no population fifth, left out. */
  readonly noBand: number;
  /** Places with a value that got no difference (any reason; includes `noBand`). */
  readonly without: number;
  /** Whether more than one parent exists; false: matched within the size fifth only. */
  readonly byParent: boolean;
}

const NO_PARENT_KEY = '';

/**
 * For each place with a value: the median of the values of the places in its parent and its fifth that belong to
 * another group, and the difference value − reference (null with fewer than `minReference` such places). Then each
 * group's n, median difference, share above and parents where it is higher.
 */
export function matchNeighbours(input: MatchInput): MatchResult {
  const min = input.minReference ?? MIN_REFERENCE;
  interface Member {
    id: string;
    group: string;
    value: number;
  }
  const buckets = new Map<string, Member[]>();
  const parents = new Set<string>();
  const parentKey = (id: string) => input.parentOf(id) ?? NO_PARENT_KEY;
  let noBand = 0;
  const groupPlaces = new Map<string, number>();
  const seen = new Set<string>();
  for (const g of input.groups) {
    groupPlaces.set(g.key, 0);
    for (const id of g.ids) {
      const value = input.value(id);
      if (value === undefined || !Number.isFinite(value) || seen.has(id)) {
        continue;
      }
      seen.add(id);
      groupPlaces.set(g.key, groupPlaces.get(g.key)! + 1);
      const band = input.bandOf.get(id);
      if (band === undefined) {
        noBand++;
        continue;
      }
      const parent = parentKey(id);
      parents.add(parent);
      const key = `${parent}\u0000${band}`;
      const list = buckets.get(key);
      const member = { id, group: g.key, value };
      if (list) {
        list.push(member);
      } else {
        buckets.set(key, [member]);
      }
    }
  }
  const places = new Map<string, PlaceMatch>();
  for (const members of buckets.values()) {
    for (const m of members) {
      const refs = members
        .filter((o) => o.group !== m.group)
        .map((o) => o.value)
        .sort((a, b) => a - b);
      const reference = refs.length >= min ? quantile(refs, 0.5) : null;
      places.set(m.id, {
        id: m.id,
        group: m.group,
        parent: input.parentOf(m.id),
        band: input.bandOf.get(m.id)!,
        references: refs.length,
        reference,
        difference: reference === null ? null : m.value - reference,
      });
    }
  }
  const groups = input.groups.map<GroupMatch>((g) => {
    const diffs: number[] = [];
    const byParent = new Map<string, number[]>();
    for (const id of g.ids) {
      const d = places.get(id)?.difference;
      if (d === null || d === undefined) {
        continue;
      }
      diffs.push(d);
      const parent = parentKey(id);
      const list = byParent.get(parent);
      if (list) {
        list.push(d);
      } else {
        byParent.set(parent, [d]);
      }
    }
    const sorted = [...diffs].sort((a, b) => a - b);
    const above = diffs.filter((d) => d > 0).length;
    const counted = [...byParent.values()].filter((l) => l.length >= MIN_PARENT_PLACES);
    const total = groupPlaces.get(g.key) ?? 0;
    return {
      key: g.key,
      places: total,
      n: diffs.length,
      without: total - diffs.length,
      median: diffs.length > 0 ? quantile(sorted, 0.5) : null,
      above,
      aboveShare: diffs.length > 0 ? above / diffs.length : null,
      parents: counted.length,
      higherParents: counted.filter(
        (l) =>
          quantile(
            [...l].sort((a, b) => a - b),
            0.5,
          ) > 0,
      ).length,
    };
  });
  return {
    places,
    groups,
    noBand,
    without: [...seen].length - [...places.values()].filter((p) => p.difference !== null).length,
    byParent: parents.size > 1,
  };
}
