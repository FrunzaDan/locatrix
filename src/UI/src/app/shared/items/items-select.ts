import { DatasetInfo } from '../../interfaces/catalog';
import { CountedItem, ItemsArtifact } from '../../interfaces/items';

/** One record with the place it is counted in. */
export interface PlacedItem {
  readonly place: string;
  readonly item: CountedItem;
}

/** The records behind one value: those of its place, or of every place inside it (a county's are its UATs'). */
export interface ItemsSelection {
  readonly items: readonly PlacedItem[];
  /** The records' weights added up: the value they make up. */
  readonly total: number;
  /** Whether a record weighs other than 1 (rooms, train calls): the list then says what each adds. */
  readonly weighted: boolean;
  /** How many places the records lie in. */
  readonly places: number;
}

/** Whether the catalog says a dataset's indicator has the records behind its values (ADR-0083). */
export function hasItems(
  dataset: Pick<DatasetInfo, 'items'> | null | undefined,
  indicatorId: string,
): boolean {
  return !!dataset?.items?.indicators.includes(indicatorId);
}

/**
 * The records of `indicator` in `period` counted in any of `places` (the place and, for a higher level, every place
 * inside it), in the file's order. Their weights add up to the place's value: the pipeline checked that for the level
 * the records are given at, and higher levels are sums of it.
 */
export function selectItems(
  file: Pick<ItemsArtifact, 'entries'>,
  indicator: string,
  period: string,
  places: ReadonlySet<string>,
): ItemsSelection {
  const items: PlacedItem[] = [];
  const where = new Set<string>();
  for (const entry of file.entries) {
    if (entry.indicator !== indicator || entry.period !== period || !places.has(entry.place)) {
      continue;
    }
    where.add(entry.place);
    for (const item of entry.items) {
      items.push({ place: entry.place, item });
    }
  }
  return {
    items,
    total: items.reduce((n, i) => n + (i.item.weight ?? 1), 0),
    weighted: items.some((i) => i.item.weight !== undefined && i.item.weight !== 1),
    places: where.size,
  };
}

/**
 * The parts of an indicator's records (ADR-0083) a place needs: a part is named after the parent of the finest places
 * with records (a town's county) or after a coarser place with records of its own, so a town needs its parent's part
 * and a county or the country the parts of the places inside it.
 */
export function itemParts(
  published: readonly string[],
  parentId: string | undefined,
  inside: ReadonlySet<string>,
): string[] {
  return published.filter((part) => part === parentId || inside.has(part));
}

/** The place and every place inside it, through `children` (a county: itself and its UATs). */
export function placeAndInside(
  id: string,
  children: (id: string) => readonly { readonly id: string }[],
): Set<string> {
  const all = new Set<string>([id]);
  const queue = [id];
  while (queue.length > 0) {
    for (const child of children(queue.pop()!)) {
      if (!all.has(child.id)) {
        all.add(child.id);
        queue.push(child.id);
      }
    }
  }
  return all;
}

/** Whether a record matches a filter text (already folded): its name, a field or its reference. */
export function itemMatches(
  item: CountedItem,
  folded: string,
  fold: (text: string) => string,
): boolean {
  if (!folded) {
    return true;
  }
  const texts = [item.name ?? '', item.ref ?? '', ...Object.values(item.fields ?? {})];
  return texts.some((t) => fold(t).includes(folded));
}
