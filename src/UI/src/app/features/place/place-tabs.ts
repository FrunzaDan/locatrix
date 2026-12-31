import { IconName } from '../../core/config/icons.constants';
import { categoryIcon } from '../../shared/indicators/data-icons';
import { TabBarTab, TabTheme } from '../../shared/ui/tab-bar/tab-bar';
import { SIMILAR_TAB } from '../../shared/url/app-links';

/**
 * The place page's tabs (2026-12-09, owner): the page is split into tabs named in the address (`?tab=economy`), the
 * Overview first and the default. A category tab holds that category's values; "Around" the places near and inside
 * it; "Data and sources" the two-source checks, gaps, sources and downloads.
 */

/** One tab: its id (in the address), its words and its picture. */
export interface PlaceTab extends TabBarTab {
  readonly icon: IconName;
}

/** The themes the category tabs stand under on a wide window, each with its categories in the order of the tabs. */
const THEMES: readonly (TabTheme & { readonly categories: readonly string[] })[] = [
  {
    id: 'people',
    icon: 'groups',
    label: $localize`:Theme over tabs of a place's page (demographics, education, health, society)@@placeTabs.theme.people:People`,
    categories: ['demographics', 'education', 'health', 'society'],
  },
  {
    id: 'money',
    icon: 'trending_up',
    label: $localize`:Theme over tabs of a place's page (economy, labour, public money, tourism)@@placeTabs.theme.money:Economy and money`,
    categories: ['economy', 'labour', 'public-money', 'tourism'],
  },
  {
    id: 'living',
    icon: 'home',
    label: $localize`:Theme over tabs of a place's page (housing, infrastructure, transport)@@placeTabs.theme.living:Living here`,
    categories: ['housing', 'infrastructure', 'transport'],
  },
  {
    id: 'land',
    icon: 'landscape',
    label: $localize`:Theme over tabs of a place's page (environment, land and buildings, heritage)@@placeTabs.theme.land:Land and environment`,
    categories: ['environment', 'land', 'heritage'],
  },
];

/**
 * The category tabs by theme, themes in the order above. A theme with one tab on this page is that tab alone, and a category
 * no theme names stands on its own after them, so a new category is never lost.
 */
function categoryTabs(
  sections: readonly { readonly id: string; readonly name: string }[],
): PlaceTab[] {
  const tabOf = (s: { readonly id: string; readonly name: string }): PlaceTab => ({
    id: s.id,
    icon: categoryIcon(s.id),
    label: s.name,
  });
  const themed = THEMES.flatMap(({ categories, ...theme }) => {
    const own = categories.flatMap((id) => sections.find((s) => s.id === id) ?? []);
    return own.map((s) => (own.length > 1 ? { ...tabOf(s), theme } : tabOf(s)));
  });
  const named = new Set(THEMES.flatMap((t) => t.categories));
  return [...themed, ...sections.filter((s) => !named.has(s.id)).map(tabOf)];
}

export const OVERVIEW_TAB = 'overview';
export const STAND_OUT_TAB = 'stand-out';
export const AROUND_TAB = 'around';
export const DATA_TAB = 'data';
/** The two lists of the Stands out tab: where the place is among the best (or highest), and the worst (or lowest). */
export const STAND_OUT_TOP = 'place-stand-out-top';
export const STAND_OUT_BOTTOM = 'place-stand-out-bottom';
/** Two places side by side (UX wave 4): shown while the address names another place (`?vs=<id>`). */
export const VERSUS_TAB = 'versus';

/**
 * The page's tabs, in order: Overview, the side-by-side tab while `versus` is given, Stands out (not on the country's
 * page), Similar places where the level has them (`similar`, ADR-0147), each category by theme, Around, Data. `versus` names the other place ("vs Cluj"); its name is null when the address
 * names no place that can be compared (the tab then says why and offers a picker).
 */
export function placeTabs(page: {
  readonly hasPlace: boolean;
  readonly isCountry: boolean;
  readonly sections: readonly { readonly id: string; readonly name: string }[];
  readonly versus?: { readonly name: string | null } | null;
  readonly similar?: boolean;
}): PlaceTab[] {
  const tabs: PlaceTab[] = [
    {
      id: OVERVIEW_TAB,
      icon: 'dashboard',
      label: $localize`:Tab of a place's page with its most important values, charts and map@@placeTabs.tab.overview:Overview`,
    },
  ];
  if (page.hasPlace && page.versus) {
    const name = page.versus.name;
    tabs.push({
      id: VERSUS_TAB,
      icon: 'compare_arrows',
      label: name
        ? $localize`:Tab of a place's page that shows it side by side with another place; NAME is the other place, e.g. vs Cluj@@placeVersus.tab.named:vs ${name}:name:`
        : $localize`:Tab of a place's page that shows it side by side with another place, before one is picked@@placeVersus.tab.plain:Side by side`,
    });
  }
  if (page.hasPlace && !page.isCountry) {
    tabs.push({
      id: STAND_OUT_TAB,
      icon: 'military_tech',
      label: $localize`:Tab of a place's page, the values where it stands out among places of its level@@placeTabs.tab.standOut:Stands out`,
    });
  }
  if (page.hasPlace && page.similar) {
    tabs.push({
      id: SIMILAR_TAB,
      icon: 'scatter_plot',
      label: $localize`:Tab of a place's page, the places most like it and where it stands among them@@similar.tab:Similar places`,
    });
  }
  tabs.push(...categoryTabs(page.sections));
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

/** The heading of the places that started alike (ADR-0066). */
export const TWINS_HEADING = 'place-twins-heading';

/**
 * The tab with the places that started alike: under the similar places, on Around where the level has none. A link from before
 * they moved (`?tab=around` with `twins` or their heading) opens it too.
 */
export function twinsTab(
  asked: string | null | undefined,
  link: { readonly twins: boolean; readonly fragment: string | null | undefined },
  hasSimilar: boolean,
): string | null | undefined {
  const wanted = link.twins || link.fragment === TWINS_HEADING;
  return wanted && (!asked || asked === AROUND_TAB)
    ? hasSimilar
      ? SIMILAR_TAB
      : AROUND_TAB
    : asked;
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
    case 'place-stand-out':
    case STAND_OUT_TOP:
    case STAND_OUT_BOTTOM:
      return STAND_OUT_TAB;
    case 'place-neighbours':
    case 'place-children':
    case 'place-nearby':
    case TWINS_HEADING:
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

/** The heading of the key values by category on the Overview. */
const KEY_VALUES = 'place-overview-categories';

/** What {@link targetOfFragment} reads of a section's datasets. */
interface TargetDataset {
  readonly dataset: { readonly id: string };
  readonly rows: readonly { readonly row: { readonly indicator: { readonly id: string } } }[];
}
interface TargetSection {
  readonly id: string;
  readonly datasets: readonly TargetDataset[];
  readonly children: readonly { readonly datasets: readonly TargetDataset[] }[];
}

/** Where a link's `#fragment` leads on the page: the tab that holds it and the element to scroll to. */
export interface FragmentTarget {
  readonly tab: string;
  readonly fragment: string;
}

/**
 * The tab and element of an address's `#fragment`: a figure (`#value-<dataset>/<indicator>`, ADR-0118) or a dataset
 * (`#place-ds-<dataset>`) opens the category that holds it, the others go by {@link tabOfFragment}. A figure drawn in
 * a bar of parts has no row of its own: its dataset is shown. Null while the place has no such data (its files may
 * still be loading) and for an unknown fragment.
 */
export function targetOfFragment(
  fragment: string | null | undefined,
  sections: readonly TargetSection[],
): FragmentTarget | null {
  if (fragment === 'place-headlines') {
    // The tiles that stood here are gone (ADR-0127): an old link leads to the key values.
    return { tab: OVERVIEW_TAB, fragment: KEY_VALUES };
  }
  const [, datasetId, indicatorId] =
    /^value-([^/]+)\/(.+)$/.exec(fragment ?? '') ?? /^place-ds-(.+)$/.exec(fragment ?? '') ?? [];
  if (!fragment || !datasetId) {
    const tab = tabOfFragment(fragment);
    return fragment && tab ? { tab, fragment } : null;
  }
  for (const section of sections) {
    const found = [...section.datasets, ...section.children.flatMap((c) => c.datasets)].filter(
      (d) => d.dataset.id === datasetId,
    );
    if (found.length > 0) {
      const row = found.some((d) => d.rows.some((r) => r.row.indicator.id === indicatorId));
      return { tab: section.id, fragment: row ? fragment : `place-ds-${datasetId}` };
    }
  }
  return null;
}

/** The address's `tab` for a tab: none for the Overview, so the page's plain address is its Overview. */
export function tabQuery(id: string): string | null {
  return id === OVERVIEW_TAB ? null : id;
}

/** The browser tab's title of a place's page; `place` is told apart from a place of the same name. */
export function placeDocumentTitle(place: string, app: string): string {
  return $localize`:Browser tab title of a place's page, e.g. Cluj · Clar@@placePage.page.documentTitle:${place}:place: · ${app}:app:`;
}
