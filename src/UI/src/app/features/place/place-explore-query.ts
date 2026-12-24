import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeoLevel } from '../../interfaces/geography';
import { isRanked } from '../../shared/indicators/indicator-traits';
import { PlaceIndicatorRow, placeHeadlines } from './place-file';

/**
 * Explore with a place selected on an indicator it has: one of the country's headline indicators, else the first on its page, else the first
 * dataset published at its level. Empty when the map does not draw the level (`level` null).
 */
export function placeExploreQuery(
  placeId: string | undefined,
  level: GeoLevel | null | undefined,
  rows: readonly PlaceIndicatorRow[],
  catalog: CatalogStore,
): Record<string, string> {
  if (!placeId || !level) {
    return {};
  }
  const ranked = rows.filter((r) => isRanked(r.indicator));
  const row = placeHeadlines(ranked, catalog.featured()?.kpis ?? [])[0]?.row ?? rows[0];
  const dataset = row?.dataset ?? catalog.datasets().find((d) => d.geoLevels.includes(level));
  const indicator = row?.indicator ?? dataset?.indicators[0];
  return {
    ...(dataset && indicator ? { dataset: dataset.id, indicator: indicator.id } : {}),
    level,
    place: placeId,
  };
}
