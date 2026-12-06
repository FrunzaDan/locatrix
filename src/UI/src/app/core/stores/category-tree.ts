import { CategoryInfo } from '../../interfaces/catalog';

/** One entry of a category filter: a top-level category (depth 0) or one of its children (depth 1). */
export interface CategoryOption {
  readonly id: string;
  readonly depth: 0 | 1;
}

/**
 * The published category an id names (ADR-0047): the id itself, or the category that lists it as an alias
 * ("administration" opens "land"). Null for an unknown id. A catalog without category info (older catalogs) keeps the
 * id as it is, so the caller judges it against the datasets' ids.
 */
export function resolveCategory(
  id: string | null | undefined,
  categories: readonly CategoryInfo[],
): string | null {
  if (!id) {
    return null;
  }
  if (categories.length === 0) {
    return id;
  }
  return (
    categories.find((c) => c.id === id)?.id ??
    categories.find((c) => c.aliases?.includes(id))?.id ??
    null
  );
}

/** The top-level category of an id: its parent, or itself when it has none (or the catalog does not name it). */
export function topLevelCategory(id: string, categories: readonly CategoryInfo[]): string {
  return categories.find((c) => c.id === id)?.parent ?? id;
}

/** The ids a filter on a category covers: the category and its children. */
export function categoryScope(id: string, categories: readonly CategoryInfo[]): string[] {
  return [id, ...categories.filter((c) => c.parent === id).map((c) => c.id)];
}

/**
 * The category filter's entries: every top-level category with the children after it, in the catalog's order, limited
 * to categories that hold a dataset (or whose child does). With no category info, the used ids, sorted.
 */
export function categoryOptions(
  categories: readonly CategoryInfo[],
  used: readonly string[],
): CategoryOption[] {
  const usedSet = new Set(used);
  if (categories.length === 0) {
    return [...usedSet].sort().map((id) => ({ id, depth: 0 }));
  }
  const known = new Set(categories.map((c) => c.id));
  const hasData = (id: string) =>
    categoryScope(id, categories).some((scoped) => usedSet.has(scoped));
  const options: CategoryOption[] = [];
  // A used id the catalog does not name is still listed (top level), after the named ones.
  const unnamed = [...usedSet].filter((id) => !known.has(id)).sort();
  for (const top of categories.filter((c) => !c.parent || !known.has(c.parent))) {
    if (!hasData(top.id)) {
      continue;
    }
    options.push({ id: top.id, depth: 0 });
    for (const child of categories.filter((c) => c.parent === top.id && usedSet.has(c.id))) {
      options.push({ id: child.id, depth: 1 });
    }
  }
  return [...options, ...unnamed.map((id): CategoryOption => ({ id, depth: 0 }))];
}

/** The path of a category for a heading: "Environment › Hazards", or just its name for a top-level one. */
export function categoryPath(
  id: string,
  categories: readonly CategoryInfo[],
  name: (id: string) => string,
): string {
  const parent = categories.find((c) => c.id === id)?.parent;
  return parent ? `${name(parent)} › ${name(id)}` : name(id);
}

/** Items in the order of the category tree (parent, then its children), stable within a category. */
export function sortByCategoryTree<T>(
  items: readonly T[],
  categoryOf: (item: T) => string,
  categories: readonly CategoryInfo[],
): T[] {
  const order = new Map(
    categoryOptions(
      categories,
      categories.map((c) => c.id),
    ).map((o, i) => [o.id, i] as const),
  );
  return items
    .map((item, index) => ({ item, index, rank: order.get(categoryOf(item)) ?? order.size }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((x) => x.item);
}
