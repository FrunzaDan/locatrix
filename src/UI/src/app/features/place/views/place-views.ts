import { WrittenView } from '../../../core/stores/country-content';
import { topLevelCategory } from '../../../core/stores/category-tree';
import { IconName } from '../../../core/config/icons.constants';
import { CategoryInfo, DatasetInfo, OverlayInfo } from '../../../interfaces/catalog';
import { PlaceArtifact } from '../../../interfaces/place';

/**
 * The written views of a place's category tabs (ADR-0104): each answers one plain question with several published figures.
 * The app knows a view by its id; the country's content says which figures fill it. A view sits at the top of the tab its
 * first figure belongs to, and the Overview links to it.
 */

export const PLACE_VIEW_IDS = [
  'budget',
  'generations',
  'childhood',
  'air',
  'train-to-work',
] as const;
export type PlaceViewId = (typeof PLACE_VIEW_IDS)[number];

export interface PlaceViewLink {
  readonly id: PlaceViewId;
  readonly title: string;
  readonly icon: IconName;
  /** The category tab it is on. */
  readonly tab: string;
  /** The id of its heading: the `#fragment` that opens it on its tab. */
  readonly anchor: string;
}

/** The view's title, as its card and the link to it say it. */
export function placeViewTitle(id: PlaceViewId): string {
  switch (id) {
    case 'budget':
      return $localize`:Title of a view on a place's page - how each 100 of the currency the local budget spends is split@@placeViews.title.budget:Where the local budget goes`;
    case 'generations':
      return $localize`:Title of a view on a place's page - how many people of each generation are registered there, over the years@@placeViews.title.generations:Your generation here`;
    case 'childhood':
      return $localize`:Title of a view on a place's page - the weather in the reader's childhood years against the last years@@placeViews.title.childhood:The climate of your childhood`;
    case 'air':
      return $localize`:Title of a view on a place's page - yearly means of polluted air at the nearest measuring station@@placeViews.title.air:The air at the nearest station`;
    case 'train-to-work':
      return $localize`:Title of a view on a place's page - direct trains to places with more jobs, there and back@@placeViews.title.train:By train to work`;
  }
}

export const PLACE_VIEW_ICONS: Readonly<Record<PlaceViewId, IconName>> = {
  budget: 'account_balance',
  generations: 'diversity_3',
  childhood: 'thermostat',
  air: 'sensors',
  'train-to-work': 'train',
};

/** The ids of the views' headings, as their cards have them. */
export const PLACE_VIEW_ANCHORS: Readonly<Record<PlaceViewId, string>> = {
  budget: 'place-budget-heading',
  generations: 'place-generations',
  childhood: 'place-childhood',
  air: 'place-air',
  'train-to-work': 'place-train',
};

/** Views that make sense only in one locality: not for a county, a region or the country. */
export const FINEST_LEVEL_VIEWS: ReadonlySet<PlaceViewId> = new Set<PlaceViewId>([
  'air',
  'train-to-work',
]);

/**
 * Whether the place has what the view starts from: a value of its first figure's first indicator, at least the figure's
 * `number` when it names one ("one station"). A view that starts from a map layer's points needs that layer and the
 * distance (`number`): that no point is near is an answer too.
 */
export function hasPlaceView(
  view: WrittenView | undefined,
  file: Pick<PlaceArtifact, 'datasets'> | null | undefined,
): boolean {
  const first = view?.figures[0];
  const ref = first?.refs[0];
  if (first && !ref) {
    return !!file && !!first.layers?.length && first.number !== undefined;
  }
  const values = file?.datasets
    .find((d) => d.id === ref?.datasetId)
    ?.indicators.find((i) => i.id === ref?.indicatorId)?.values;
  const latest = values?.filter((v) => v !== null).at(-1);
  return typeof latest === 'number' && latest >= (first?.number ?? -Infinity);
}

/** The top-level category of the view's first figure (its dataset, else its map layer): the tab it is shown on. */
export function tabOfView(
  view: WrittenView | undefined,
  datasets: readonly DatasetInfo[],
  categories: readonly CategoryInfo[],
  overlays: readonly OverlayInfo[] = [],
): string | null {
  const first = view?.figures[0];
  const id = first?.refs[0]?.datasetId;
  const category = id
    ? datasets.find((d) => d.id === id)?.category
    : overlays.find((o) => o.id === first?.layers?.[0])?.category;
  return category ? topLevelCategory(category, categories) : null;
}
