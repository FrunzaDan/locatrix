import { IconName } from '../../core/config/icons.constants';

/**
 * Icons that say what kind of data something is (UX wave 2): one icon per catalog category, so a dataset, an
 * indicator, an overlay or an example question carries the same picture everywhere. Category ids are the catalog's
 * generic themes (not a country's or a dataset's ids); a category the map does not know gets {@link FALLBACK_CATEGORY_ICON},
 * so a new category in the catalog never breaks a page. Icons are decoration next to the category's name: never the
 * only label (`aria-hidden` on the icon).
 */
export const CATEGORY_ICONS: Readonly<Record<string, IconName>> = {
  civic: 'how_to_vote',
  climate: 'thermostat',
  demographics: 'groups',
  economy: 'trending_up',
  education: 'school',
  environment: 'forest',
  hazards: 'crisis_alert',
  health: 'medical_services',
  heritage: 'castle',
  housing: 'home',
  infrastructure: 'construction',
  labour: 'work',
  land: 'landscape',
  'public-money': 'account_balance',
  safety: 'shield',
  society: 'diversity_3',
  tourism: 'luggage',
  transport: 'directions_bus',
};

export const FALLBACK_CATEGORY_ICON: IconName = 'category';

/** The icon of a catalog category id (`dataset.category`, `overlay.category`); the fallback for unknown or missing ids. */
export function categoryIcon(category: string | null | undefined): IconName {
  if (category == null) return FALLBACK_CATEGORY_ICON;
  return Object.hasOwn(CATEGORY_ICONS, category)
    ? CATEGORY_ICONS[category]
    : FALLBACK_CATEGORY_ICON;
}

/** The icon of a live (browser-direct) layer: a sensor feed, whatever its category. */
export const LIVE_LAYER_ICON: IconName = 'sensors';

/**
 * The icon of a change between two values: up, down or flat (|change| below `flatBelow`, in the change's own units).
 * Direction only: whether up is better is the rating's job (colour, words), never this icon's.
 */
export function changeIcon(change: number, flatBelow = 0): IconName {
  if (!Number.isFinite(change) || Math.abs(change) <= flatBelow) return 'trending_flat';
  return change > 0 ? 'trending_up' : 'trending_down';
}
