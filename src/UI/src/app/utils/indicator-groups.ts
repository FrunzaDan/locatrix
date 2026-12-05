import { IndicatorOption } from '../services/catalog-store.service';
import { GeoLevel } from '../interfaces/geography';
import { IndicatorRef, indicatorKey } from '../interfaces/catalog';
import { isModelled } from './indicator-kind';
import { isRanked, offeredInPickers } from './indicator-traits';

export interface IndicatorGroup {
  readonly label: string;
  readonly items: readonly { readonly label: string; readonly value: string }[];
}

/**
 * Indicator picker options grouped by dataset, optionally only datasets published at a given level (or at one of
 * several levels).
 */
export function groupIndicators(
  options: readonly IndicatorOption[],
  level?: GeoLevel | readonly GeoLevel[],
): IndicatorGroup[] {
  const levels: readonly GeoLevel[] | null =
    level === undefined ? null : typeof level === 'string' ? [level] : level;
  const groups = new Map<string, { label: string; items: { label: string; value: string }[] }>();
  for (const o of options) {
    // A band's bounds are published but never offered on their own (ADR-0041 amendment).
    if ((levels && !o.dataset.geoLevels.some((l) => levels.includes(l))) || !offeredInPickers(o)) {
      continue;
    }
    const group = groups.get(o.dataset.id) ?? { label: o.dataset.title, items: [] };
    group.items.push({ label: o.indicator.name, value: o.key });
    groups.set(o.dataset.id, group);
  }
  return [...groups.values()];
}

/** The groups with only the items `keep` accepts (an axis's partners, ADR-0048); groups left empty are dropped. */
export function filterGroups(
  groups: readonly IndicatorGroup[],
  keep: (value: string) => boolean,
): IndicatorGroup[] {
  return groups
    .map((g) => ({ label: g.label, items: g.items.filter((i) => keep(i.value)) }))
    .filter((g) => g.items.length > 0);
}

/**
 * The keys in the order a picker's default is taken from, each tier in its own order: observed indicators that may be
 * ranked, then modelled ones (ADR-0041), then the rest (ADR-0048). A default never opens on an election, identity or
 * justice value, on category codes, or on a projection, while another indicator exists.
 */
export function rankedFirst(
  keys: readonly string[],
  option: (key: string) => IndicatorOption | null | undefined,
): string[] {
  const tier = (key: string) => {
    const o = option(key);
    return !o || !isRanked(o.indicator) ? 2 : isModelled(o.indicator) ? 1 : 0;
  };
  return [0, 1, 2].flatMap((t) => keys.filter((k) => tier(k) === t));
}

/**
 * {@link rankedFirst} with the country's featured indicators (catalog `countries[].featured`: KPIs, then rankings) at the
 * head, in that order, when they are offered and in the first tier. Analytics opens on the indicators the country is
 * summed up by, chosen by the catalog and never by id, and their files are small national ones (wave 16).
 */
export function featuredFirst(
  keys: readonly string[],
  featured: readonly IndicatorRef[],
  option: (key: string) => IndicatorOption | null | undefined,
): string[] {
  const ordered = rankedFirst(keys, option);
  const firstTier = new Set(
    ordered.filter((k) => {
      const o = option(k);
      return !!o && isRanked(o.indicator) && !isModelled(o.indicator);
    }),
  );
  const head = [...new Set(featured.map(indicatorKey))].filter((k) => firstTier.has(k));
  const inHead = new Set(head);
  return [...head, ...ordered.filter((k) => !inHead.has(k))];
}
