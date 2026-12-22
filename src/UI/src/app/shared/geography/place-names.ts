import { computed, inject, Injectable } from '@angular/core';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GeoEntity } from '../../interfaces/geography';
import { parentNameOf } from '../hover-card/parent-name';

/** The one form of a place written with its parent: "Florești, Cluj"; the bare name when it has none to show. */
export function withParent(name: string, parent: string | undefined): string {
  return parent ? `${name}, ${parent}` : name;
}

/** The name without the parent {@link withParent} added, for a hover card that has the parent on its own line. */
export function withoutParent(name: string, parent: string | null | undefined): string {
  const end = parent ? `, ${parent}` : '';
  return end && name.endsWith(end) ? name.slice(0, -end.length) : name;
}

/**
 * The places whose name occurs more than once in their level, each with its parent ("Albești, Botoșani"), by id. A
 * name that occurs once is not in the map, so it stays short.
 */
export function repeatedNameLabels(
  places: readonly GeoEntity[],
  parentName: (id: string) => string | undefined,
): ReadonlyMap<string, string> {
  const byLevelAndName = new Map<string, GeoEntity[]>();
  for (const p of places) {
    const key = `${p.level}|${p.name}`;
    const same = byLevelAndName.get(key);
    if (same) {
      same.push(p);
    } else {
      byLevelAndName.set(key, [p]);
    }
  }
  return new Map(
    [...byLevelAndName.values()]
      .filter((same) => same.length > 1)
      .flatMap((same) => same.map((p) => [p.id, withParent(p.name, parentName(p.id))] as const)),
  );
}

/** What stands between the names of a list: a semicolon when a name has a comma of its own. */
export function listSeparator(names: readonly string[]): string {
  return names.some((n) => n.includes(',')) ? '; ' : ', ';
}

/** Names of places in a sentence: "Cluj, Sibiu", or "Albești, Botoșani; Zimbor". */
export function joinPlaceNames(names: readonly string[]): string {
  return names.join(listSeparator(names));
}

/** Place names for lists of a level's places: two places of the same name can be told apart. */
@Injectable({ providedIn: 'root' })
export class PlaceNames {
  private readonly geography = inject(GeographyStore);
  /** Computed once for all levels when the geography loads, never per row. */
  private readonly repeated = computed(() =>
    repeatedNameLabels(this.geography.entities(), parentNameOf(this.geography)),
  );

  /** The place's name, with its parent when another place of its level has the same name. */
  name(id: string): string {
    return this.repeated().get(id) ?? this.geography.name(id);
  }

  /** {@link name}, or undefined for a place the geography does not have (or has not loaded yet). */
  known(id: string): string | undefined {
    return this.geography.entity(id) ? this.name(id) : undefined;
  }
}
