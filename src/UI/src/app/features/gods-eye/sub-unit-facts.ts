import { GeoEntity, GeoLevel } from '../../interfaces/geography';

/**
 * The dossier's line about the places inside a place, one per level of them: "98 × Municipality · commune: 83 ·
 * town: 15" (the data has each kind in the singular only, so its number stands after it). A place can hold places of
 * two levels (the country its regions and counties; a county's region lists the counties through `memberOf`), so each
 * level is counted on its own. Kinds are named only where some place of that level has one: a region's counties give
 * "6 × County", never "other: 6".
 */
export function subUnitFacts(
  children: readonly GeoEntity[],
  levelName: (level: GeoLevel) => string,
  other: string,
): string[] {
  const byLevel = new Map<GeoLevel, GeoEntity[]>();
  for (const child of children) {
    byLevel.set(child.level, [...(byLevel.get(child.level) ?? []), child]);
  }
  // Fewer places first: the coarser level leads (8 regions before 42 counties).
  return [...byLevel.entries()]
    .sort((a, b) => a[1].length - b[1].length)
    .map(([level, places]) => {
      const head = `${places.length} × ${levelName(level)}`;
      if (!places.some((p) => p.kind)) {
        return head;
      }
      const byKind = new Map<string, number>();
      for (const place of places) {
        const kind = place.kind ?? other;
        byKind.set(kind, (byKind.get(kind) ?? 0) + 1);
      }
      const kinds = [...byKind.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([kind, n]) => `${kind}: ${n}`)
        .join(' · ');
      return `${head} · ${kinds}`;
    });
}
