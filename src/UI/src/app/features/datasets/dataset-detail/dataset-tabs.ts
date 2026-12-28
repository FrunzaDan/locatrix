import { IconName } from '../../../core/config/icons.constants';
import { FLAGS_ANCHOR, flagAnchor } from '../../../shared/url/app-links';
import { PageTab } from '../../../core/stores/page-tabs.service';

/**
 * The dataset page's tabs (UX wave 3, ADR-0079; the place page's pattern, ADR-0078): the tab is named in the address
 * (`?tab=indicators`), the Overview first and the default (no parameter). Indicators holds the table that
 * `#indicator-<id>` links point at; Sources the licences and attributions; Details the metadata and provenance.
 */

/** One tab: its id (in the address), its words and its picture. */
export interface DatasetTab {
  readonly id: string;
  readonly label: string;
  readonly icon: IconName;
}

export const OVERVIEW_TAB = 'overview';
export const INDICATORS_TAB = 'indicators';
export const SOURCES_TAB = 'sources';
export const DETAILS_TAB = 'details';

/** The page's tabs, in order: Overview, Indicators, Sources and licences, Details and provenance. */
export function datasetTabs(): DatasetTab[] {
  return [
    {
      id: OVERVIEW_TAB,
      icon: 'dashboard',
      label: $localize`:Tab of a dataset's page with its map, how its values spread and its coverage@@datasetOverview.tab.overview:Overview`,
    },
    {
      id: INDICATORS_TAB,
      icon: 'table_rows',
      label: $localize`:Tab of a dataset's page with the table of its indicators@@datasetOverview.tab.indicators:Indicators`,
    },
    {
      id: SOURCES_TAB,
      icon: 'account_balance',
      label: $localize`:Tab of a dataset's page with its sources, licences and required attributions@@datasetOverview.tab.sources:Sources and licences`,
    },
    {
      id: DETAILS_TAB,
      icon: 'history',
      label: $localize`:Tab of a dataset's page with its metadata, provenance, notes and source addresses@@datasetOverview.tab.details:Details and provenance`,
    },
  ];
}

/** The tab shown: the one the address names when the page has it, else the Overview. */
export function activeTab(tabs: readonly DatasetTab[], asked: string | null | undefined): string {
  return asked && tabs.some((t) => t.id === asked) ? asked : OVERVIEW_TAB;
}

/**
 * The tab that holds what a link's `#fragment` points at: an indicator's row (`#indicator-<id>`, `datasetLink`) or its
 * connected data (`#connected-<id>`, `connectedLink`) opens Indicators, a status flag (`#flag-<code>`, `flagLink`) Details, the
 * sections their tabs; null for an unknown fragment.
 */
export function tabOfFragment(fragment: string | null | undefined): string | null {
  if (!fragment) {
    return null;
  }
  if (fragment.startsWith('indicator-') || fragment.startsWith('connected-')) {
    return INDICATORS_TAB;
  }
  if (fragment.startsWith(flagAnchor(''))) {
    return DETAILS_TAB;
  }
  switch (fragment) {
    case 'dataset-sources':
      return SOURCES_TAB;
    case 'dataset-details':
    case 'dataset-provenance':
    case FLAGS_ANCHOR:
      return DETAILS_TAB;
    default:
      return null;
  }
}

/** The address's `tab` for a tab: none for the Overview, so the page's plain address is its Overview. */
export function tabQuery(id: string): string | null {
  return id === OVERVIEW_TAB ? null : id;
}

/**
 * The tabs as the search palette offers them ("On this page"), each a link to the dataset page on that tab; `kept` is
 * the rest of the address, which a change of tab leaves as it is.
 */
export function datasetPageTabs(
  datasetId: string,
  tabs: readonly DatasetTab[],
  kept: Readonly<Record<string, string | undefined>> = {},
): PageTab[] {
  return tabs.map((t) => ({
    id: t.id,
    label: t.label,
    link: { commands: ['/datasets', datasetId], queryParams: { ...kept, tab: tabQuery(t.id) } },
  }));
}

/** The indicator an address's `#fragment` names (`#indicator-<id>` or `#connected-<id>`); null for any other. */
export function indicatorOfFragment(fragment: string | null | undefined): string | null {
  return /^(?:indicator|connected)-(.+)$/.exec(fragment ?? '')?.[1] ?? null;
}
