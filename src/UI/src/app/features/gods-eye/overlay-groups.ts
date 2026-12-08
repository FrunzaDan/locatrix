import { CategoryInfo } from '../../interfaces/catalog';
import { OverlayEntry } from './overlay-entry';

/** The overlay switches of one catalog category, as the layer panel lists them under a sub-heading. */
export interface OverlayGroup {
  /** The catalog's category id (the key of the group; never typed in app code). */
  readonly id: string;
  readonly name: string;
  readonly entries: readonly OverlayEntry[];
  /** How many of the group's overlays are on. */
  readonly on: number;
}

/**
 * Groups overlays by their catalog category, in the catalog's category order; a category the catalog does not name
 * follows, in the order its first overlay appears, under its id. Overlays keep their own order within a group, and a
 * category without overlays is left out.
 */
export function groupOverlays(
  entries: readonly OverlayEntry[],
  categories: readonly CategoryInfo[],
  name: (id: string) => string,
): OverlayGroup[] {
  const byCategory = new Map<string, OverlayEntry[]>();
  for (const entry of entries) {
    const list = byCategory.get(entry.info.category);
    if (list) {
      list.push(entry);
    } else {
      byCategory.set(entry.info.category, [entry]);
    }
  }
  const order = [
    ...categories.map((c) => c.id).filter((id) => byCategory.has(id)),
    ...[...byCategory.keys()].filter((id) => !categories.some((c) => c.id === id)),
  ];
  return order.map((id) => {
    const list = byCategory.get(id) ?? [];
    return { id, name: name(id), entries: list, on: list.filter((e) => e.active).length };
  });
}
