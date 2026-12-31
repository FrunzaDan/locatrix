import type { CatalogStore } from '../../../core/stores/catalog-store.service';
import type { ContentStore } from '../../../core/stores/content-store.service';
import type { WrittenView } from '../../../core/stores/country-content';
import { IndicatorOption } from '../../../interfaces/catalog';

/** The country's written view (ADR-0104) that says which indicators hold the distances, and the tab's words. */
const LARGE_CITIES_VIEW = 'large-cities';
/** Its figure: the distance, then the category that names the nearest city. */
const DISTANCE_FIGURE = 'distance';

/** The published distances the tab reads, and the country's words on them. */
export interface DistanceOffer {
  readonly view: WrittenView;
  /** How far the nearest large city is, in km. */
  readonly km: IndicatorOption;
  /** Which city that is: a categorical indicator. */
  readonly city: IndicatorOption;
}

/**
 * What the Distance tab is built on (ADR-0146): undefined while the content or the catalog loads, null where the country
 * has no such view or its indicators are not in the catalog (no tab then). In the page's own chunk: keep it small.
 */
export function distanceOffer(
  content: Pick<ContentStore, 'settled' | 'view'>,
  catalog: Pick<CatalogStore, 'catalog' | 'indicatorOption'>,
): DistanceOffer | null | undefined {
  if (!content.settled() || !catalog.catalog()) {
    return undefined;
  }
  const view = content.view(LARGE_CITIES_VIEW);
  const refs = view?.figures.find((f) => f.id === DISTANCE_FIGURE)?.refs;
  const km = catalog.indicatorOption(refs?.[0]);
  const city = catalog.indicatorOption(refs?.[1]);
  return view && km && city ? { view, km, city } : null;
}
