import { GeoEntity, GeoLevel } from '../../../interfaces/geography';
import { CATEGORICAL } from '../../../core/theme/palette';
import { fold } from '../../../core/i18n/text';

/** What the place search offers. */
export interface EntityOptionsInput {
  /** The levels the dataset is published at. */
  readonly levels: readonly GeoLevel[];
  /** The country's levels, coarse first: the order of the options. */
  readonly levelOrder: readonly GeoLevel[];
  /** Levels with published boundaries. */
  readonly mappedLevels: readonly GeoLevel[];
  readonly entities: readonly GeoEntity[];
  readonly entity: (id: string | undefined) => GeoEntity | undefined;
  readonly byName: (a: string, b: string) => number;
}

/**
 * Entities of the levels the dataset is published at. A place whose parent is at a level with published boundaries
 * is labelled with it ("Florești, Cluj"), so same-named places can be told apart; no level is named here.
 */
export function entityOptions(input: EntityOptionsInput) {
  return input.entities
    .filter((e) => input.levels.includes(e.level))
    .map((e) => {
      const parent = input.entity(e.parentId);
      const label =
        parent && input.mappedLevels.includes(parent.level) ? `${e.name}, ${parent.name}` : e.name;
      return {
        value: e.id,
        level: input.levelOrder.indexOf(e.level),
        label,
        search: fold(label),
      };
    })
    .sort((a, b) => a.level - b.level || input.byName(a.label, b.label));
}

/** Colour slot per entity, kept while it stays selected (colour follows the entity, never its position). */
export function colourSlots(
  ids: readonly string[],
  previous: ReadonlyMap<string, number> | undefined,
): ReadonlyMap<string, number> {
  const slots = new Map<string, number>();
  for (const id of ids) {
    const slot = previous?.get(id);
    if (slot !== undefined) {
      slots.set(id, slot);
    }
  }
  for (const id of ids) {
    if (!slots.has(id)) {
      const used = new Set(slots.values());
      slots.set(
        id,
        CATEGORICAL.findIndex((_, i) => !used.has(i)),
      );
    }
  }
  return slots;
}
