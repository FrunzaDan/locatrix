import { IconName } from './icons.constants';

export interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: IconName;
  /** The letter after `g` that goes to this page (the shortcut sheet lists it); unique among the items. */
  readonly shortcutKey?: string;
}

/** Page names in the navigation, in the build's language (ADR-0026); the route titles use the same words. */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    path: '/dashboard',
    shortcutKey: 'd',
    label: $localize`:Name of the overview page in the navigation@@core.nav.dashboard:Dashboard`,
    icon: 'dashboard',
  },
  {
    path: '/explore',
    shortcutKey: 'e',
    label: $localize`:Name of the page that maps one indicator, in the navigation@@core.nav.explore:Explore`,
    icon: 'map',
  },
  {
    path: '/gods-eye',
    shortcutKey: 'm',
    label: $localize`:Name of the full-screen map page in the navigation (a product name)@@core.nav.godsEye:God's Eye`,
    icon: 'visibility',
  },
  {
    path: '/datasets',
    shortcutKey: 's',
    label: $localize`:Name of the dataset catalog page in the navigation@@core.nav.datasets:Datasets`,
    icon: 'database',
  },
  {
    path: '/find',
    shortcutKey: 'f',
    label: $localize`:Name of the page that finds places by conditions on their values, in the navigation@@placeFinder.nav.find:Find places`,
    icon: 'tune',
  },
  {
    path: '/compare',
    shortcutKey: 'c',
    label: $localize`:Name of the page that shows up to three places side by side, in the navigation@@comparePage.nav.compare:Compare places`,
    icon: 'compare_arrows',
  },
  {
    path: '/claims',
    label: $localize`:Name of the page that sets what people say about a place beside the figures, in the navigation and the search@@placeClaims.nav.claims:Check a claim`,
    icon: 'fact_check',
  },
  {
    path: '/analytics',
    shortcutKey: 'a',
    label: $localize`:Name of the compare and correlation page in the navigation@@core.nav.analytics:Analytics`,
    icon: 'show_chart',
  },
  {
    path: '/about',
    label: $localize`:Name of the about and methodology page in the navigation@@about.nav.about:About`,
    icon: 'info',
  },
];

export const ADMIN_ITEMS: readonly NavItem[] = [
  {
    path: '/admin',
    label: $localize`:Name of the build report page in the navigation@@core.nav.admin:Data operations`,
    icon: 'settings',
  },
];

/** The navigation icon of a page path (`/datasets`), for the page's header; null when no item has that path. */
export function navIcon(path: string): IconName | null {
  return [...NAV_ITEMS, ...ADMIN_ITEMS].find((i) => i.path === path)?.icon ?? null;
}
