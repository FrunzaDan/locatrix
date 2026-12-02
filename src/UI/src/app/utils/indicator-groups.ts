import { IndicatorOption } from '../services/catalog-store.service';
import { GeoLevel } from '../interfaces/geography';

export interface IndicatorGroup {
  readonly label: string;
  readonly items: readonly { readonly label: string; readonly value: string }[];
}

/** Indicator picker options grouped by dataset, optionally only datasets published at a given level. */
export function groupIndicators(
  options: readonly IndicatorOption[],
  level?: GeoLevel,
): IndicatorGroup[] {
  const groups = new Map<string, { label: string; items: { label: string; value: string }[] }>();
  for (const o of options) {
    if (level && !o.dataset.geoLevels.includes(level)) {
      continue;
    }
    const group = groups.get(o.dataset.id) ?? { label: o.dataset.title, items: [] };
    group.items.push({ label: o.indicator.name, value: o.key });
    groups.set(o.dataset.id, group);
  }
  return [...groups.values()];
}
