import { DatasetInfo, IndicatorDefinition } from '../../../interfaces/catalog';
import { BoundaryFeature, GeoLevel } from '../../../interfaces/geography';
import { CategoryHighlight } from '../overview/place-overview';
import { RowView } from '../place-dataset.component';

/**
 * Pure helpers of the Around tab's small maps (UX wave 4, ADR-0079): which key values get a map, which of a level's
 * boundary features are the place's children. Nothing is computed into a new figure.
 */

/** At most this many small maps for one level. */
export const INSIDE_MAPS = 6;

/** One key value drawn as a map at a children's level, with the place's own row (its reference line). */
export interface InsideValue {
  readonly dataset: DatasetInfo;
  readonly indicator: IndicatorDefinition;
  readonly own: RowView;
}

/**
 * The key values to draw at `level`: the Overview's picks (`highlights`, already free of sensitive, categorical and
 * modelled values), those of a dataset published at the level, one per dataset and one population, taking each
 * category's best pick before any category's second so one topic does not fill the grid; at most `max`.
 */
export function insideValues(
  highlights: readonly CategoryHighlight[],
  level: GeoLevel,
  max = INSIDE_MAPS,
): InsideValue[] {
  const depth = Math.max(0, ...highlights.map((h) => h.metrics.length));
  const picked: InsideValue[] = [];
  const datasets = new Set<string>();
  let population = false;
  for (let i = 0; i < depth && picked.length < max; i++) {
    for (const highlight of highlights) {
      const own = highlight.metrics[i];
      if (!own || picked.length >= max) {
        continue;
      }
      const { dataset, indicator } = own.row;
      const isPopulation = !!indicator.concept?.startsWith('population');
      if (
        !dataset.geoLevels.includes(level) ||
        datasets.has(dataset.id) ||
        (isPopulation && population)
      ) {
        continue;
      }
      datasets.add(dataset.id);
      population ||= isPopulation;
      picked.push({ dataset, indicator, own });
    }
  }
  return picked;
}

/** The boundary features whose id is in `ids`, in the file's order; the file's other places are not drawn. */
export function childFeatures(
  features: readonly BoundaryFeature[],
  ids: ReadonlySet<string>,
): BoundaryFeature[] {
  return features.filter((f) => ids.has(f.properties?.id ?? f.id));
}

/** A level the reader can pick: its id, how many places the place has there, and whether its file is heavy. */
export interface InsideLevel {
  readonly id: GeoLevel;
  readonly places: readonly string[];
  /** True when the catalog publishes the level's boundaries as tiles: its GeoJSON is too big to load unasked. */
  readonly heavy: boolean;
}

/**
 * The levels of the place's children that have boundaries (`withBoundaries`), coarse first as `groups` come, each with
 * the ids of its places; `heavy` says whether a level's boundaries are tiled in the catalog.
 */
export function insideLevels(
  groups: readonly {
    readonly level: GeoLevel;
    readonly places: readonly { readonly id: string }[];
  }[],
  withBoundaries: readonly GeoLevel[],
  heavy: (level: GeoLevel) => boolean,
): InsideLevel[] {
  return groups
    .filter((g) => withBoundaries.includes(g.level) && g.places.length > 0)
    .map((g) => ({ id: g.level, places: g.places.map((p) => p.id), heavy: heavy(g.level) }));
}

/** A byte count as megabytes with one decimal ("1.9 MB"), written in the page's locale; empty when unknown. */
export function megabytes(bytes: number | null, locale: string): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes <= 0) {
    return '';
  }
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'megabyte',
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
  }).format(bytes / 1_000_000);
}
