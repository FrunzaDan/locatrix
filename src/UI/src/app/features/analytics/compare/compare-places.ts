import { GeoEntity, GeoLevel } from '../../../interfaces/geography';
import { CATEGORICAL } from '../../../core/theme/palette';
import { fold } from '../../../core/i18n/text';
import { withParent } from '../../../shared/geography/place-names';

/** What the place search offers. */
export interface EntityOptionsInput {
  /** The levels the dataset is published at. */
  readonly levels: readonly GeoLevel[];
  /** The country's levels, coarse first: the order of the options. */
  readonly levelOrder: readonly GeoLevel[];
  readonly entities: readonly GeoEntity[];
  /** A place's parent as it is shown with it (`parentNameOf`: never the country). */
  readonly parentName: (id: string) => string | undefined;
  readonly byName: (a: string, b: string) => number;
}

/**
 * Entities of the levels the dataset is published at. A place below another one than the country is
 * labelled with it ("Florești, Cluj"), so same-named places can be told apart; no level is named here.
 */
export function entityOptions(input: EntityOptionsInput) {
  return input.entities
    .filter((e) => input.levels.includes(e.level))
    .map((e) => {
      const label = withParent(e.name, input.parentName(e.id));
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

/** Up to 50 places for the typed text, ignoring case and diacritics (ș/ş, ț/ţ, ă, â, î); none already compared. */
export function suggested(
  options: ReturnType<typeof entityOptions>,
  selection: readonly string[],
  query: string,
): ReturnType<typeof entityOptions> {
  const q = fold(query.trim());
  return options
    .filter((o) => !selection.includes(o.value) && (!q || o.search.includes(q)))
    .slice(0, 50);
}
