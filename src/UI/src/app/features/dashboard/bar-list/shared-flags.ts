import { ValueFlag } from '../../../shared/analytics/flags';

/**
 * The flags every item of a list carries, when they are all the same (same code and label, in any order): the list
 * then says them once instead of once per row. Fewer than two items, an item without flags, or any difference: none
 * (each row keeps its own flags).
 */
export function sharedFlags(
  items: readonly { readonly flags?: readonly ValueFlag[] }[],
): readonly ValueFlag[] {
  if (items.length < 2) {
    return [];
  }
  const keyOf = (flags: readonly ValueFlag[]): string =>
    flags
      .map((f) => `${f.code}\u0000${f.label}`)
      .sort()
      .join('\u0001');
  const first = items[0].flags ?? [];
  if (first.length === 0) {
    return [];
  }
  const key = keyOf(first);
  return items.every((i) => keyOf(i.flags ?? []) === key) ? first : [];
}
