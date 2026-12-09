import { IconName } from '../../core/config/icons.constants';
import { categoryIcon } from '../../shared/indicators/data-icons';

/**
 * The place page's tabs (2026-12-09, owner): the page is split into tabs named in the address (`?tab=economy`), the
 * Overview first and the default. A category tab holds that category's values; "Around" the places near and inside
 * it; "Data and sources" the two-source checks, gaps, sources and downloads.
 */

/** One tab: its id (in the address), its words and its picture. */
export interface PlaceTab {
  readonly id: string;
  readonly label: string;
  readonly icon: IconName;
}

export const OVERVIEW_TAB = 'overview';
export const STAND_OUT_TAB = 'stand-out';
export const AROUND_TAB = 'around';
export const DATA_TAB = 'data';

/** The page's tabs, in order: Overview, Stands out (not on the country's page), each category, Around, Data. */
export function placeTabs(page: {
  readonly hasPlace: boolean;
  readonly isCountry: boolean;
  readonly sections: readonly { readonly id: string; readonly name: string }[];
}): PlaceTab[] {
  const tabs: PlaceTab[] = [
    {
      id: OVERVIEW_TAB,
      icon: 'dashboard',
      label: $localize`:Tab of a place's page with its most important values, charts and map@@placeTabs.tab.overview:Overview`,
    },
  ];
  if (page.hasPlace && !page.isCountry) {
    tabs.push({
      id: STAND_OUT_TAB,
      icon: 'military_tech',
      label: $localize`:Tab of a place's page, the values where it stands out among places of its level@@placeTabs.tab.standOut:Stands out`,
    });
  }
  for (const s of page.sections) {
    tabs.push({ id: s.id, icon: categoryIcon(s.id), label: s.name });
  }
  tabs.push({
    id: AROUND_TAB,
    icon: 'my_location',
    label: $localize`:Tab of a place's page, its neighbours, the places inside it, points nearby and places that started alike@@placeTabs.tab.around:Around`,
  });
  if (page.hasPlace) {
    tabs.push({
      id: DATA_TAB,
      icon: 'database',
      label: $localize`:Tab of a place's page, its two-source checks, data gaps, sources, licences and downloads@@placeTabs.tab.data:Data and sources`,
    });
  }
  return tabs;
}

/** The tab shown: the one the address names when the page has it, else the Overview. */
export function activeTab(tabs: readonly PlaceTab[], asked: string | null | undefined): string {
  return asked && tabs.some((t) => t.id === asked) ? asked : OVERVIEW_TAB;
}

/**
 * The tab that holds what an old link's `#fragment` pointed at (the page scrolled before it had tabs): a category's
 * heading opens its tab, the other sections theirs; null for an unknown fragment.
 */
export function tabOfFragment(fragment: string | null | undefined): string | null {
  if (!fragment) {
    return null;
  }
  const category = /^place-category-(.+)$/.exec(fragment);
  if (category) {
    return category[1];
  }
  switch (fragment) {
    case 'place-headlines':
      return OVERVIEW_TAB;
    case 'place-stand-out':
      return STAND_OUT_TAB;
    case 'place-neighbours':
    case 'place-children':
    case 'place-nearby':
    case 'place-twins-heading':
      return AROUND_TAB;
    case 'place-two-sources':
    case 'place-gaps':
    case 'place-sources':
    case 'place-downloads':
      return DATA_TAB;
    default:
      return null;
  }
}

/** The address's `tab` for a tab: none for the Overview, so the page's plain address is its Overview. */
export function tabQuery(id: string): string | null {
  return id === OVERVIEW_TAB ? null : id;
}
