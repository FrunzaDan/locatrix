import { UntranslatedUnit, untranslatedUnit } from '../../core/data/catalog-text';
import { isModelled } from '../../core/data/indicator-kind';
import {
  CategoryInfo,
  DatasetInfo,
  IndicatorDefinition,
  OverlayInfo,
} from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { isRanked, offeredInPickers } from '../../shared/indicators/indicator-traits';

/**
 * Pure helpers of a category's page (`/categories/<id>`, UX wave 3, ADR-0079): which category an id opens, what the
 * hero counts, which level the small maps use, which key values they show and how the datasets are grouped. Everything
 * is read or counted from the catalog; nothing is computed into a new figure.
 */

/** What an id in the address opens: a published category, the category an old id moved to, or nothing. */
export type CategoryResolution =
  | { readonly kind: 'found'; readonly id: string }
  | { readonly kind: 'moved'; readonly id: string }
  | { readonly kind: 'unknown' };

/**
 * The category an id names: itself when the catalog names it (or, in a catalog without category info, when a dataset
 * or overlay uses it); the category that lists it as an alias (ADR-0047, "administration" opens "land"); else unknown.
 */
export function resolveCategoryPage(
  id: string,
  categories: readonly CategoryInfo[],
  used: readonly string[],
): CategoryResolution {
  if (categories.length === 0) {
    return used.includes(id) ? { kind: 'found', id } : { kind: 'unknown' };
  }
  if (categories.some((c) => c.id === id)) {
    return { kind: 'found', id };
  }
  const moved = categories.find((c) => c.aliases?.includes(id));
  return moved ? { kind: 'moved', id: moved.id } : { kind: 'unknown' };
}

/** What the hero counts, all read from the catalog. */
export interface CategoryCounts {
  readonly datasets: number;
  readonly indicators: number;
  /** The levels of `levelOrder` (the levels with boundaries) any of the datasets has values at, in that order. */
  readonly levels: readonly GeoLevel[];
  /** The ids of the datasets' and overlays' sources, each once, in first-seen order. */
  readonly sources: readonly string[];
  readonly overlays: number;
  /** The newest period of a dataset with an observed indicator (a modelled 2100 is not "latest"); null for none. */
  readonly latestPeriod: string | null;
}

export function categoryCounts(
  datasets: readonly DatasetInfo[],
  overlays: readonly OverlayInfo[],
  levelOrder: readonly GeoLevel[],
): CategoryCounts {
  const levels = new Set(datasets.flatMap((d) => d.geoLevels));
  return {
    datasets: datasets.length,
    indicators: datasets.reduce((n, d) => n + d.indicators.length, 0),
    levels: levelOrder.filter((l) => levels.has(l)),
    sources: [...new Set([...datasets, ...overlays].flatMap((d) => d.sourceIds))],
    overlays: overlays.length,
    latestPeriod:
      datasets
        .filter((d) => d.indicators.some((i) => !isModelled(i)))
        .flatMap((d) => d.periods.at(-1) ?? [])
        .sort()
        .at(-1) ?? null,
  };
}

/** A boundary level as the small maps' level choice sees it. */
export interface MapLevelOption {
  readonly id: GeoLevel;
  /** How many places the level has (0 while the geography is loading). */
  readonly places: number;
  /** True when the catalog publishes the level as vector tiles: its GeoJSON is too big to draw many times. */
  readonly tiled: boolean;
}

/**
 * The level the small maps are drawn at: of the levels whose boundaries come as one GeoJSON file (not tiled: the
 * pipeline tiles the big ones), the one with the most places; ties (and a geography not loaded yet) go to the later
 * level in the catalog's order (finer). Null when no level qualifies.
 */
export function mapLevel(levels: readonly MapLevelOption[]): GeoLevel | null {
  let best: MapLevelOption | null = null;
  for (const level of levels) {
    if (!level.tiled && (!best || level.places >= best.places)) {
      best = level;
    }
  }
  return best?.id ?? null;
}

/** At most this many small maps on a category's page. */
export const KEY_MAPS = 6;
/** A dataset with at least this many periods has a long series. */
export const LONG_SERIES = 5;
/** A dataset whose newest period is at most this many years before the catalog's newest is recent. */
export const RECENT_YEARS = 3;

/** One key value of the category: a dataset's indicator. */
export interface KeyValue {
  readonly dataset: DatasetInfo;
  readonly indicator: IndicatorDefinition;
}

/**
 * How strongly an indicator asks to be one of the category's small maps (the place Overview's rule, ADR-0078, read
 * from the catalog instead of a place's values); null when it may not be: no values at the map's level, sensitive or
 * categorical (never ranked or coloured by judgement, ADR-0048), modelled (ADR-0041), a band's bound, no period.
 * Otherwise a population +8, a direction (a better side) +4, a rate or share +2, a long series +1, a recent one +1,
 * values the source publishes at the level itself (not summed up by Locatrix) +1.
 */
export function keyValueScore(
  dataset: DatasetInfo,
  indicator: IndicatorDefinition,
  level: GeoLevel,
  latestYear: number,
): number | null {
  if (
    !dataset.geoLevels.includes(level) ||
    dataset.periods.length === 0 ||
    !isRanked(indicator) ||
    isModelled(indicator) ||
    !offeredInPickers({ dataset, indicator })
  ) {
    return null;
  }
  let score = 0;
  if (indicator.concept?.startsWith('population')) {
    score += 8;
  }
  if (indicator.direction) {
    score += 4;
  }
  if (isRate(indicator)) {
    score += 2;
  }
  if (dataset.periods.length >= LONG_SERIES) {
    score += 1;
  }
  const year = yearOf(dataset.periods.at(-1));
  if (year !== null && latestYear - year <= RECENT_YEARS) {
    score += 1;
  }
  if (!indicator.derivedLevels.includes(level)) {
    score += 1;
  }
  return score;
}

/**
 * An indicator of a rate or share: its unit a percentage or "per …" (per inhabitant, per 1,000 inhabitants, per km²).
 * Read from the published unit (`untranslatedUnit`): a translated one ("lei pe locuitor") says "per" in other words.
 */
export function isRate(indicator: Pick<IndicatorDefinition, 'unit'> & UntranslatedUnit): boolean {
  return /%|\bper\b|\//i.test(untranslatedUnit(indicator));
}

/** The year a period starts with ("2024", "2024-Q3"), or null. */
export function yearOf(period: string | null | undefined): number | null {
  const year = Number(/^\d{4}/.exec(period ?? '')?.[0]);
  return Number.isFinite(year) && year > 0 ? year : null;
}

/** The newest year any observed dataset has a period in; null for none. */
export function latestYear(datasets: readonly DatasetInfo[]): number | null {
  const years = datasets
    .filter((d) => d.indicators.some((i) => !isModelled(i)))
    .map((d) => yearOf(d.periods.at(-1)))
    .filter((y): y is number => y !== null);
  return years.length > 0 ? Math.max(...years) : null;
}

/**
 * The category's key values for the small maps: the best-scored indicators ({@link keyValueScore}), one per dataset so
 * one table does not fill the page, and one population (several population tables would draw the same map), at most
 * `max`; ties keep the catalog's order.
 */
export function keyValues(
  datasets: readonly DatasetInfo[],
  level: GeoLevel,
  latest: number,
  max = KEY_MAPS,
): KeyValue[] {
  const scored = datasets
    .flatMap((dataset) => dataset.indicators.map((indicator) => ({ dataset, indicator })))
    .map((value, order) => ({
      value,
      order,
      score: keyValueScore(value.dataset, value.indicator, level, latest),
    }))
    .filter((s): s is { value: KeyValue; order: number; score: number } => s.score !== null)
    .sort((a, b) => b.score - a.score || a.order - b.order);
  const picked: KeyValue[] = [];
  const used = new Set<string>();
  let population = false;
  for (const { value } of scored) {
    if (picked.length >= max) {
      break;
    }
    const isPopulation = !!value.indicator.concept?.startsWith('population');
    if (!used.has(value.dataset.id) && !(isPopulation && population)) {
      used.add(value.dataset.id);
      population ||= isPopulation;
      picked.push(value);
    }
  }
  return picked;
}

/** The datasets of one category on the page: the category's own, then each sub-category's. */
export interface DatasetGroup {
  readonly id: string;
  /** True for a sub-category's group (its heading links to its own page). */
  readonly child: boolean;
  readonly datasets: readonly DatasetInfo[];
}

/**
 * The category's datasets grouped: its own first, then each child category in the catalog's order; a group without
 * datasets is left out. Datasets keep the catalog's order.
 */
export function datasetGroups(
  id: string,
  categories: readonly CategoryInfo[],
  datasets: readonly DatasetInfo[],
): DatasetGroup[] {
  const ids = [id, ...categories.filter((c) => c.parent === id).map((c) => c.id)];
  return ids
    .map((group, i) => ({
      id: group,
      child: i > 0,
      datasets: datasets.filter((d) => d.category === group),
    }))
    .filter((g) => g.datasets.length > 0);
}

/** The first and last period of a list ("2010–2024", one period alone); empty for none. */
export function periodSpan(periods: readonly string[], format: (p: string) => string): string {
  const first = periods.at(0);
  const last = periods.at(-1);
  if (!first || !last) {
    return '';
  }
  return first === last ? format(first) : `${format(first)}–${format(last)}`;
}
