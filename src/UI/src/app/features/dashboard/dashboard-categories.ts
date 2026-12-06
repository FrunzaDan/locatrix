import { CategoryInfo, DatasetInfo } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { topLevelCategory } from '../../core/stores/category-tree';
import { includesModelled, isModelled } from '../../core/data/indicator-kind';

/** What the dashboard's category tile says about one catalog category. All numbers are read from the catalog. */
export interface CategoryTile {
  readonly id: string;
  readonly datasets: number;
  readonly indicators: number;
  /**
   * The newest period any dataset of the category with an observed indicator has (as published); null when none
   * lists one. A modelled dataset's 2100 is not "latest" (ADR-0041).
   */
  readonly latestPeriod: string | null;
  /** True when one of the category's indicators is modelled: the tile says "includes modelled data" (ADR-0041). */
  readonly modelled: boolean;
  /** Per published boundary level (coarse first): how many of the category's datasets have values at it. */
  readonly levels: readonly { readonly level: GeoLevel; readonly datasets: number }[];
}

/**
 * One tile per top-level category of the listed datasets, sorted by id; a child category's datasets count in its
 * parent's tile (ADR-0047). Without category info every category is top level. A level appears only where at least one dataset has it,
 * so a category never claims coverage the catalog does not state.
 */
export function categoryTiles(
  datasets: readonly Pick<DatasetInfo, 'category' | 'indicators' | 'periods' | 'geoLevels'>[],
  boundaryLevels: readonly GeoLevel[],
  categories: readonly CategoryInfo[] = [],
): CategoryTile[] {
  const byCategory = new Map<string, typeof datasets>();
  for (const d of datasets) {
    const top = topLevelCategory(d.category, categories);
    byCategory.set(top, [...(byCategory.get(top) ?? []), d]);
  }
  return [...byCategory.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, list]) => ({
      id,
      datasets: list.length,
      indicators: list.reduce((n, d) => n + d.indicators.length, 0),
      latestPeriod:
        list
          .filter((d) => d.indicators.some((i) => !isModelled(i)))
          .flatMap((d) => d.periods.at(-1) ?? [])
          .sort()
          .at(-1) ?? null,
      modelled: includesModelled(list.flatMap((d) => d.indicators)),
      levels: boundaryLevels
        .map((level) => ({
          level,
          datasets: list.filter((d) => d.geoLevels.includes(level)).length,
        }))
        .filter((l) => l.datasets > 0),
    }));
}
